// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Vec2 } from '../sim/planner'
import type { Terrain } from '../sim/terrain'
import { ROVER } from '../sim/config'
import { sim, useUI } from '../state/store'
import { ROUTE, routeMaterial, trackMaterial } from './materials'
import { cursor } from './cursor'

type Ribbon = { geo: THREE.BufferGeometry; samples: Vec2[]; arc: number[]; length: number }

/** Smooth the polyline and lay a terrain-hugging ribbon along it. uv.x = arc length (m). */
const buildRibbon = (terrain: Terrain, pts: Vec2[], width: number, lift: number, step = 0.5, smooth = true): Ribbon | null => {
  if (pts.length < 2) return null
  let samples: Vec2[]
  if (smooth && pts.length > 2) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal')
    const n = Math.max(8, Math.ceil(curve.getLength() / step))
    samples = curve.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z }))
  } else {
    samples = []
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]
      const b = pts[i]
      const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step))
      for (let k = i === 1 ? 0 : 1; k <= n; k++) samples.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n })
    }
  }
  const N = samples.length
  if (N < 2) return null
  const pos = new Float32Array(N * 2 * 3)
  const uv = new Float32Array(N * 2 * 2)
  const idx: number[] = []
  const arc: number[] = []
  let s = 0
  for (let i = 0; i < N; i++) {
    const p = samples[i]
    if (i > 0) s += Math.hypot(p.x - samples[i - 1].x, p.z - samples[i - 1].z)
    arc.push(s)
    const a = samples[Math.max(0, i - 1)]
    const b = samples[Math.min(N - 1, i + 1)]
    let tx = b.x - a.x
    let tz = b.z - a.z
    const l = Math.hypot(tx, tz) || 1
    tx /= l
    tz /= l
    const nx = -tz * width * 0.5
    const nz = tx * width * 0.5
    const lx = p.x + nx
    const lz = p.z + nz
    const rx = p.x - nx
    const rz = p.z - nz
    pos.set([lx, terrain.height(lx, lz) + lift, lz, rx, terrain.height(rx, rz) + lift, rz], i * 6)
    uv.set([s, 0, s, 1], i * 4)
    if (i < N - 1) {
      const k = i * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeBoundingSphere()
  return { geo, samples, arc, length: s }
}

const withStartFade = (m: THREE.ShaderMaterial) => {
  m.uniforms.uStart = { value: 0 }
  m.fragmentShader = m.fragmentShader
    .replace('uniform float uTime,', 'uniform float uStart, uTime,')
    .replace('void main() {', 'void main() {\n        if (vUv.x < uStart) discard;')
    .replace('smoothstep(0.0, 2.0, vUv.x)', 'smoothstep(uStart, uStart + 2.5, vUv.x)')
  return m
}

/** Active A* route (cyan chevrons). The part already driven is clipped. */
export const Route = ({ terrain }: { terrain: Terrain }) => {
  const mesh = useRef<THREE.Mesh>(null)
  const glow = useRef<THREE.Mesh>(null)
  const mat = useMemo(() => withStartFade(routeMaterial(ROUTE)), [])
  const glowMat = useMemo(() => {
    const m = withStartFade(routeMaterial(ROUTE))
    m.uniforms.uOpacity.value = 0.22
    return m
  }, [])
  const ribbon = useRef<Ribbon | null>(null)
  const version = useRef(-1)
  const pathRef = useRef<Vec2[] | null>(null)
  const cursorIdx = useRef(0)

  useFrame(({ clock }) => {
    if (sim.path !== pathRef.current || version.current !== sim.version.terrain) {
      pathRef.current = sim.path
      version.current = sim.version.terrain
      ribbon.current?.geo.dispose()
      ribbon.current = buildRibbon(terrain, sim.path, 1.0, 0.16)
      const glowR = buildRibbon(terrain, sim.path, 3.2, 0.12)
      cursorIdx.current = 0
      if (mesh.current) mesh.current.geometry = ribbon.current?.geo ?? new THREE.BufferGeometry()
      if (glow.current) {
        glow.current.geometry.dispose()
        glow.current.geometry = glowR?.geo ?? new THREE.BufferGeometry()
      }
      mat.uniforms.uLength.value = glowMat.uniforms.uLength.value = ribbon.current?.length ?? 1
    }
    const rb = ribbon.current
    const visible = !!rb && sim.path.length > 1
    if (mesh.current) mesh.current.visible = visible
    if (glow.current) glow.current.visible = visible
    if (!rb) return
    // Clip the driven part: nearest ribbon sample to the rover, searched forward.
    const r = sim.rover
    let best = cursorIdx.current
    let bestD = Infinity
    for (let i = cursorIdx.current; i < Math.min(rb.samples.length, cursorIdx.current + 60); i++) {
      const d = Math.hypot(rb.samples[i].x - r.x, rb.samples[i].z - r.z)
      if (d < bestD) {
        bestD = d
        best = i
      }
    }
    cursorIdx.current = best
    const start = bestD < 4 ? rb.arc[best] : 0
    mat.uniforms.uStart.value = glowMat.uniforms.uStart.value = Math.max(0, start - 0.5)
    mat.uniforms.uTime.value = glowMat.uniforms.uTime.value = clock.elapsedTime
  })

  useEffect(() => () => ribbon.current?.geo.dispose(), [])

  return (
    <>
      <mesh ref={glow} material={glowMat} userData={{ perc: 'route' }} raycast={() => null} renderOrder={2} frustumCulled={false} />
      <mesh ref={mesh} material={mat} userData={{ perc: 'route' }} raycast={() => null} renderOrder={3} frustumCulled={false} />
    </>
  )
}

/** The other planner's route, shown dashed in compare mode. */
export const AltRoute = ({ terrain }: { terrain: Terrain }) => {
  const compare = useUI((s) => s.compare)
  const mesh = useRef<THREE.Mesh>(null)
  const mat = useMemo(() => {
    const m = routeMaterial(new THREE.Color('#ffffff'), true)
    m.uniforms.uOpacity.value = 0.8
    return m
  }, [])
  const ref = useRef<unknown>(null)
  useFrame(() => {
    const alt = sim.alt
    if (alt !== ref.current) {
      ref.current = alt
      const rb = alt?.ok ? buildRibbon(terrain, alt.path, 0.45, 0.2) : null
      if (mesh.current) {
        mesh.current.geometry.dispose()
        mesh.current.geometry = rb?.geo ?? new THREE.BufferGeometry()
      }
      mat.uniforms.uLength.value = rb?.length ?? 1
    }
    if (mesh.current) mesh.current.visible = compare && !!sim.alt?.ok && sim.path.length > 1
  })
  return <mesh ref={mesh} material={mat} userData={{ perc: 'route' }} raycast={() => null} renderOrder={4} frustumCulled={false} />
}

/** Twin wheel tracks pressed into the dust, built from the mission trace. */
export const Tracks = ({ terrain }: { terrain: Terrain }) => {
  const left = useRef<THREE.Mesh>(null)
  const right = useRef<THREE.Mesh>(null)
  const mat = useMemo(() => trackMaterial(), [])
  const len = useRef(-1)
  useFrame(() => {
    const n = sim.trace.length
    if (n === len.current) return
    len.current = n
    const pts = sim.trace.slice(-1600)
    for (const [ref, side] of [
      [left, 1],
      [right, -1],
    ] as const) {
      const off = ROVER.track * 1.18 * side
      const shifted: Vec2[] = pts.map((p) => {
        const h = (p.heading * Math.PI) / 180
        return { x: p.x + Math.cos(h) * off, z: p.z - Math.sin(h) * off }
      })
      // Drop near-duplicate samples (rover standing still).
      const clean = shifted.filter((p, i) => i === 0 || Math.hypot(p.x - shifted[i - 1].x, p.z - shifted[i - 1].z) > 0.15)
      const rb = clean.length > 1 ? buildRibbon(terrain, clean, 0.32, 0.05, 0.5, false) : null
      if (ref.current) {
        ref.current.geometry.dispose()
        ref.current.geometry = rb?.geo ?? new THREE.BufferGeometry()
      }
    }
  })
  return (
    <>
      <mesh ref={left} material={mat} userData={{ perc: 'fx' }} raycast={() => null} frustumCulled={false} />
      <mesh ref={right} material={mat} userData={{ perc: 'fx' }} raycast={() => null} frustumCulled={false} />
    </>
  )
}

/** Waypoint beacon. Turns red when the planner reports the goal blocked. */
export const Waypoint = ({ terrain }: { terrain: Terrain }) => {
  const g = useRef<THREE.Group>(null)
  const pulse = useRef<THREE.Mesh>(null)
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff6a2b', transparent: true, depthWrite: false, toneMapped: false }), [])
  const beamMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color('#ff6a2b') } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 uColor; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 1.6) * 0.75; gl_FragColor = vec4(uColor * a, 1.0); }',
      }),
    [],
  )
  useFrame(({ clock }) => {
    const w = sim.waypoint
    if (!g.current) return
    g.current.visible = !!w
    if (!w) return
    g.current.position.set(w.x, terrain.height(w.x, w.z) + 0.06, w.z)
    const blocked = sim.plan && !sim.plan.ok
    const c = blocked ? '#ff2d3d' : sim.status === 'arrived' ? '#4dffb0' : '#ff6a2b'
    ringMat.color.set(c)
    beamMat.uniforms.uColor.value.set(c)
    const t = (clock.elapsedTime * 0.8) % 1
    if (pulse.current) {
      pulse.current.scale.setScalar(1 + t * 2.4)
      ;(pulse.current.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.8
    }
  })
  return (
    <group ref={g} userData={{ perc: 'fx' }}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={ringMat} raycast={() => null}>
        <ringGeometry args={[1.25, 1.45, 64]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} material={ringMat} raycast={() => null}>
        <circleGeometry args={[0.28, 32]} />
      </mesh>
      <mesh ref={pulse} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <ringGeometry args={[1.3, 1.4, 64]} />
        <meshBasicMaterial color="#ff6a2b" transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, 9, 0]} material={beamMat} raycast={() => null}>
        <cylinderGeometry args={[0.12, 0.5, 18, 16, 1, true]} />
      </mesh>
    </group>
  )
}

/** Hover reticle showing what a click will do. */
export const Reticle = ({ terrain }: { terrain: Terrain }) => {
  const g = useRef<THREE.Group>(null)
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#3ee6ff', transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }), [])
  useFrame(({ clock }) => {
    if (!g.current) return
    const tool = useUI.getState().tool
    g.current.visible = cursor.visible
    g.current.position.set(cursor.x, terrain.height(cursor.x, cursor.z) + 0.1, cursor.z)
    g.current.rotation.y = clock.elapsedTime * 0.6
    mat.color.set(tool === 'rock' ? '#ff6a2b' : '#3ee6ff')
    g.current.scale.setScalar(tool === 'rock' ? 1.4 : 1)
  })
  return (
    <group ref={g} userData={{ perc: 'fx' }}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, (i * Math.PI) / 2]} material={mat} raycast={() => null}>
          <ringGeometry args={[0.9, 1.05, 16, 1, 0.15, Math.PI / 2 - 0.3]} />
        </mesh>
      ))}
    </group>
  )
}
