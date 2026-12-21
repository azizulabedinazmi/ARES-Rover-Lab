// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { WHEEL_OFFSETS, localToWorld } from '../sim/rover'
import { sim } from '../state/store'

const COUNT = 700
const WIND = new THREE.Vector3(0.9, 0, 0.35)

const pointsMaterial = (color: string, size: number) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uSize: { value: size }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aAlpha; attribute float aSize;
      varying float vA;
      uniform float uSize, uScale;
      void main() {
        vA = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = uSize * aSize * uScale / max(0.5, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vA;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d) * vA;
        if (a < 0.003) discard;
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  })

/** Dust kicked up by the wheels: spawned at the contact points, drifts downwind and fades. */
export const WheelDust = () => {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(COUNT), 1))
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(COUNT), 1))
    return g
  }, [])
  const mat = useMemo(() => pointsMaterial('#c98f68', 140), [])
  const state = useMemo(() => ({ vel: new Float32Array(COUNT * 3), life: new Float32Array(COUNT), max: new Float32Array(COUNT).fill(1), next: 0, acc: 0 }), [])

  useFrame(({ size }, dt) => {
    dt = Math.min(dt, 0.05)
    mat.uniforms.uScale.value = size.height / 900
    const r = sim.rover
    const pos = geo.attributes.position as THREE.BufferAttribute
    const alpha = geo.attributes.aAlpha as THREE.BufferAttribute
    const sz = geo.attributes.aSize as THREE.BufferAttribute
    const speed = Math.abs(r.speed) + Math.abs(r.yawRate) * 0.8
    state.acc += speed * dt * 38
    while (state.acc >= 1) {
      state.acc -= 1
      const w = Math.floor(Math.random() * 6)
      const [lx, lz] = WHEEL_OFFSETS[w]
      const p = localToWorld(r.x, r.z, r.heading, lx * 1.18, lz - 0.25 * Math.sign(r.speed || 1))
      const i = state.next
      state.next = (state.next + 1) % COUNT
      pos.setXYZ(i, p.x + (Math.random() - 0.5) * 0.3, r.wheelY[w] + 0.12, p.z + (Math.random() - 0.5) * 0.3)
      const back = -Math.sign(r.speed || 1) * 0.6
      state.vel[i * 3] = Math.sin(r.heading) * back + (Math.random() - 0.5) * 0.7
      state.vel[i * 3 + 1] = 0.35 + Math.random() * 0.6
      state.vel[i * 3 + 2] = Math.cos(r.heading) * back + (Math.random() - 0.5) * 0.7
      state.life[i] = 0
      state.max[i] = 1.6 + Math.random() * 1.8
      sz.setX(i, 0.5 + Math.random() * 0.8)
    }
    for (let i = 0; i < COUNT; i++) {
      if (state.life[i] >= state.max[i]) {
        alpha.setX(i, 0)
        continue
      }
      state.life[i] += dt
      const t = state.life[i] / state.max[i]
      state.vel[i * 3 + 1] -= dt * 0.25
      pos.setXYZ(
        i,
        pos.getX(i) + (state.vel[i * 3] + WIND.x * t) * dt,
        Math.max(pos.getY(i) + state.vel[i * 3 + 1] * dt, pos.getY(i) - 0.01),
        pos.getZ(i) + (state.vel[i * 3 + 2] + WIND.z * t) * dt,
      )
      alpha.setX(i, Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.42)
      sz.setX(i, sz.getX(i) + dt * 0.9)
    }
    pos.needsUpdate = alpha.needsUpdate = sz.needsUpdate = true
  })

  return <points geometry={geo} material={mat} userData={{ perc: 'fx' }} frustumCulled={false} raycast={() => null} />
}

/** Fine suspended dust drifting through the air around the camera's focus. */
export const AmbientDust = () => {
  const N = 900
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const p = new Float32Array(N * 3)
    const a = new Float32Array(N)
    const s = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      p.set([(Math.random() - 0.5) * 120, Math.random() * 18, (Math.random() - 0.5) * 120], i * 3)
      a[i] = 0.08 + Math.random() * 0.18
      s[i] = 0.2 + Math.random() * 0.5
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(a, 1))
    g.setAttribute('aSize', new THREE.BufferAttribute(s, 1))
    return g
  }, [])
  const mat = useMemo(() => pointsMaterial('#f0c9a8', 90), [])
  const ref = useRef<THREE.Points>(null)
  useFrame(({ size, clock }, dt) => {
    mat.uniforms.uScale.value = size.height / 900
    const r = sim.rover
    const pos = geo.attributes.position as THREE.BufferAttribute
    const t = clock.elapsedTime
    for (let i = 0; i < N; i++) {
      let x = pos.getX(i) + (WIND.x * 1.4 + Math.sin(t * 0.3 + i) * 0.2) * dt
      let z = pos.getZ(i) + (WIND.z * 1.4) * dt
      // Wrap around the rover so the volume follows the action.
      if (x - r.x > 60) x -= 120
      if (x - r.x < -60) x += 120
      if (z - r.z > 60) z -= 120
      if (z - r.z < -60) z += 120
      pos.setX(i, x)
      pos.setZ(i, z)
    }
    pos.needsUpdate = true
    if (ref.current) ref.current.position.y = sim.rover.y - 2
  })
  return <points ref={ref} geometry={geo} material={mat} userData={{ perc: 'fx' }} frustumCulled={false} raycast={() => null} />
}
