// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { ROVER } from '../sim/config'
import { WHEEL_OFFSETS, localToWorld, type RoverState } from '../sim/rover'
import { sim } from '../state/store'

const Z = new THREE.Vector3(0, 0, 1)
const _m = new THREE.Matrix4()
const _inv = new THREE.Matrix4()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)

export const bodyQuaternion = (r: RoverState, out = new THREE.Quaternion()) =>
  out.setFromEuler(_e.set(-r.pitch, r.heading, r.roll, 'YXZ'))

/** Navcam pose on top of the mast, looking forward and slightly down. */
export const MAST_HEAD = new THREE.Vector3(0.45, 1.72, 0.98)
const CAM_TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, Math.PI, 0, 'YXZ'))
export const navcamPose = (r: RoverState, pos: THREE.Vector3, quat: THREE.Quaternion) => {
  bodyQuaternion(r, quat)
  pos.copy(MAST_HEAD).applyQuaternion(quat).add(_p.set(r.x, r.y, r.z))
  quat.multiply(CAM_TILT)
}

const stripeTexture = (draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const useMaterials = () =>
  useMemo(() => {
    const solar = stripeTexture((g, w, h) => {
      g.fillStyle = '#141d33'
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 16; j++) {
          g.fillStyle = (i + j) % 2 ? '#1c2a4a' : '#1a2644'
          g.fillRect(i * 32 + 2, j * 16 + 1, 28, 14)
        }
      }
      g.strokeStyle = 'rgba(160,180,220,0.25)'
      g.lineWidth = 1
      for (let i = 0; i <= 8; i++) {
        g.beginPath()
        g.moveTo(i * 32, 0)
        g.lineTo(i * 32, h)
        g.stroke()
      }
    })
    const tread = stripeTexture((g, w, h) => {
      g.fillStyle = '#a7a39b'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#5d5953'
      for (let i = 0; i < 24; i++) {
        const x = (i / 24) * w
        g.beginPath()
        g.moveTo(x, 0)
        g.lineTo(x + 5, h * 0.5)
        g.lineTo(x, h)
        g.lineTo(x + 3, h)
        g.lineTo(x + 8, h * 0.5)
        g.lineTo(x + 3, 0)
        g.fill()
      }
    })
    return {
      paint: new THREE.MeshStandardMaterial({ color: '#e7e2d8', roughness: 0.55, metalness: 0.05 }),
      deck: new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.7, metalness: 0.15 }),
      dark: new THREE.MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.5, metalness: 0.6 }),
      metal: new THREE.MeshStandardMaterial({ color: '#9a9894', roughness: 0.35, metalness: 0.85 }),
      gold: new THREE.MeshStandardMaterial({ color: '#c89a4a', roughness: 0.3, metalness: 0.9 }),
      accent: new THREE.MeshStandardMaterial({ color: '#ff6a2b', emissive: '#ff6a2b', emissiveIntensity: 0.6, roughness: 0.4 }),
      glass: new THREE.MeshStandardMaterial({ color: '#0d1b22', emissive: '#2ad4ff', emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.8 }),
      solar: new THREE.MeshStandardMaterial({ map: solar, roughness: 0.28, metalness: 0.55 }),
      tire: new THREE.MeshStandardMaterial({ map: tread, roughness: 0.6, metalness: 0.7 }),
      hub: new THREE.MeshStandardMaterial({ color: '#3b3b3d', roughness: 0.4, metalness: 0.8 }),
    }
  }, [])

type Mats = ReturnType<typeof useMaterials>

const Box = ({ s, p, m, r }: { s: [number, number, number]; p: [number, number, number]; m: THREE.Material; r?: [number, number, number] }) => (
  <mesh position={p} rotation={r} material={m} castShadow receiveShadow>
    <boxGeometry args={s} />
  </mesh>
)

const Body = ({ m }: { m: Mats }) => (
  <group>
    {/* warm electronics box */}
    <Box s={[1.5, 0.48, 2.1]} p={[0, 0, 0]} m={m.paint} />
    <Box s={[1.64, 0.06, 2.24]} p={[0, 0.27, 0]} m={m.deck} />
    <Box s={[1.56, 0.08, 2.16]} p={[0, -0.25, 0]} m={m.dark} />
    <Box s={[0.02, 0.05, 1.7]} p={[0.76, 0.12, 0]} m={m.accent} />
    <Box s={[0.02, 0.05, 1.7]} p={[-0.76, 0.12, 0]} m={m.accent} />
    {/* solar wings */}
    {[1, -1].map((s) => (
      <group key={s} position={[s * 1.33, 0.34, -0.05]} rotation={[0, 0, s * -0.04]}>
        <Box s={[1.06, 0.05, 2.06]} p={[0, -0.01, 0]} m={m.deck} />
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.solar} receiveShadow>
          <planeGeometry args={[1.0, 2.0]} />
        </mesh>
      </group>
    ))}
    {/* mast + navcam head */}
    <mesh position={[0.45, 0.95, 0.86]} material={m.metal} castShadow>
      <cylinderGeometry args={[0.055, 0.07, 1.36, 12]} />
    </mesh>
    <group position={[0.45, 1.72, 0.9]}>
      <Box s={[0.56, 0.24, 0.3]} p={[0, 0, 0]} m={m.paint} />
      <Box s={[0.6, 0.04, 0.34]} p={[0, 0.14, 0]} m={m.dark} />
      {[-0.17, 0.17].map((x) => (
        <mesh key={x} position={[x, 0.01, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={m.glass}>
          <cylinderGeometry args={[0.055, 0.055, 0.04, 16]} />
        </mesh>
      ))}
      <mesh position={[0, 0.01, 0.16]} rotation={[Math.PI / 2, 0, 0]} material={m.accent}>
        <cylinderGeometry args={[0.025, 0.025, 0.04, 10]} />
      </mesh>
    </group>
    {/* high-gain antenna */}
    <group position={[-0.45, 0.32, -0.55]}>
      <mesh position={[0, 0.16, 0]} material={m.metal}>
        <cylinderGeometry args={[0.04, 0.04, 0.32, 8]} />
      </mesh>
      <mesh position={[0, 0.36, 0]} rotation={[0.6, 0.4, 0]} material={m.paint} castShadow>
        <cylinderGeometry args={[0.34, 0.06, 0.1, 24]} />
      </mesh>
    </group>
    {/* UHF whip */}
    <mesh position={[-0.66, 0.62, 0.3]} material={m.dark}>
      <cylinderGeometry args={[0.018, 0.018, 0.7, 6]} />
    </mesh>
    {/* power unit with fins at the rear */}
    <group position={[0, 0.2, -1.28]} rotation={[-0.75, 0, 0]}>
      <mesh material={m.dark} castShadow>
        <cylinderGeometry args={[0.19, 0.19, 0.72, 16]} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Box key={i} s={[0.02, 0.66, 0.2]} p={[Math.cos((i * Math.PI) / 3) * 0.22, 0, Math.sin((i * Math.PI) / 3) * 0.22]} r={[0, -(i * Math.PI) / 3, 0]} m={m.dark} />
      ))}
    </group>
    {/* stowed robotic arm and turret */}
    <Box s={[1.0, 0.09, 0.09]} p={[0, -0.02, 1.13]} m={m.metal} />
    <Box s={[0.1, 0.1, 0.22]} p={[0.5, -0.02, 1.05]} m={m.metal} />
    <mesh position={[-0.55, -0.02, 1.2]} rotation={[0, 0, Math.PI / 2]} material={m.gold} castShadow>
      <cylinderGeometry args={[0.15, 0.15, 0.2, 14]} />
    </mesh>
    {/* hazcams */}
    {[-0.3, 0.3].map((x) => (
      <mesh key={x} position={[x, -0.16, 1.07]} rotation={[Math.PI / 2, 0, 0]} material={m.glass}>
        <cylinderGeometry args={[0.04, 0.04, 0.04, 12]} />
      </mesh>
    ))}
  </group>
)

const Bar = ({ barRef, m }: { barRef: (el: THREE.Mesh | null) => void; m: THREE.Material }) => (
  <mesh ref={barRef} material={m} castShadow>
    <boxGeometry args={[0.09, 0.09, 1]} />
  </mesh>
)

const placeBar = (bar: THREE.Mesh | undefined, a: THREE.Vector3, b: THREE.Vector3) => {
  if (!bar) return
  const d = _p.subVectors(b, a)
  const len = d.length()
  bar.position.addVectors(a, b).multiplyScalar(0.5)
  bar.quaternion.setFromUnitVectors(Z, d.normalize())
  bar.scale.set(1, 1, Math.max(0.01, len))
}

export const Rover = () => {
  const m = useMaterials()
  const root = useRef<THREE.Group>(null)
  const ring = useRef<THREE.Mesh>(null)
  const wheels = useRef<(THREE.Group | null)[]>([])
  const spins = useRef<(THREE.Group | null)[]>([])
  const bars = useRef<THREE.Mesh[]>([])
  const tireGeo = useMemo(() => new THREE.CylinderGeometry(ROVER.wheelRadius, ROVER.wheelRadius, 0.34, 32, 1).rotateZ(Math.PI / 2), [])
  const hubs = useMemo(() => Array.from({ length: 6 }, () => new THREE.Vector3()), [])
  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3() }), [])

  useFrame(() => {
    const r = sim.rover
    const g = root.current
    if (!g) return
    g.position.set(r.x, r.y, r.z)
    bodyQuaternion(r, g.quaternion)
    _inv.copy(_m.compose(g.position, g.quaternion, _s)).invert()

    for (let w = 0; w < 6; w++) {
      const [lx, lz] = WHEEL_OFFSETS[w]
      const p = localToWorld(r.x, r.z, r.heading, lx, lz)
      hubs[w].set(p.x, r.wheelY[w] + ROVER.wheelRadius, p.z).applyMatrix4(_inv)
      // Keep the hub laterally fixed in the body frame; only height follows terrain.
      hubs[w].x = lx * 1.18
      hubs[w].z = lz
      const wg = wheels.current[w]
      if (wg) {
        wg.position.copy(hubs[w])
        const corner = w % 3 !== 1 ? (w % 3 === 0 ? 1 : -1) : 0
        wg.rotation.y = THREE.MathUtils.clamp(corner * r.yawRate * 0.55, -0.5, 0.5)
      }
      const sp = spins.current[w]
      if (sp) sp.rotation.x = r.wheelSpin
    }

    // Rocker-bogie linkage drawn between the body pivots and the wheel hubs.
    let bi = 0
    for (const side of [0, 3]) {
      const sx = side === 0 ? 1 : -1
      const F = hubs[side]
      const M = hubs[side + 1]
      const B = hubs[side + 2]
      const rockerPivot = tmp.a.set(sx * 1.0, -0.12, 0.25)
      const bogiePivot = tmp.b.set(sx * 1.32, (M.y + B.y) / 2 + 0.42, (M.z + B.z) / 2)
      const kneeF = tmp.c.set(sx * 1.32, F.y + 0.5, F.z - 0.12)
      placeBar(bars.current[bi++], rockerPivot, kneeF)
      placeBar(bars.current[bi++], kneeF, tmp.d.copy(F).setX(sx * 1.32))
      placeBar(bars.current[bi++], rockerPivot, bogiePivot)
      placeBar(bars.current[bi++], bogiePivot, tmp.d.copy(M).setX(sx * 1.32).setY(M.y + 0.05))
      placeBar(bars.current[bi++], bogiePivot, tmp.d.copy(B).setX(sx * 1.32).setY(B.y + 0.05))
    }

    if (ring.current) {
      ring.current.position.set(r.x, sim.terrain.height(r.x, r.z) + 0.07, r.z)
    }
  })

  return (
    <>
      <group ref={root} userData={{ perc: 'rover' }}>
        <Body m={m} />
        {Array.from({ length: 10 }, (_, i) => (
          <Bar key={i} m={m.metal} barRef={(el) => { if (el) bars.current[i] = el }} />
        ))}
        {WHEEL_OFFSETS.map((_, w) => (
          <group key={w} ref={(el) => void (wheels.current[w] = el)}>
            <group ref={(el) => void (spins.current[w] = el)}>
              <mesh geometry={tireGeo} material={m.tire} castShadow receiveShadow />
              <mesh position={[w < 3 ? 0.175 : -0.175, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={m.hub}>
                <cylinderGeometry args={[0.16, 0.16, 0.03, 6]} />
              </mesh>
            </group>
          </group>
        ))}
      </group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} userData={{ perc: 'fx' }} raycast={() => null}>
        <ringGeometry args={[2.7, 2.78, 64]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.28} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  )
}
