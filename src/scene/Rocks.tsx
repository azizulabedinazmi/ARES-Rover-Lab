// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { createNoise2D, mulberry32 } from '../sim/noise'
import { SITE_SIZE, WORLD_SIZE } from '../sim/config'
import type { Terrain } from '../sim/terrain'
import { sim } from '../state/store'

const MAX_ROCKS = 400
const PEBBLES = 2600

/** Irregular boulder: displaced icosphere with a flattened base. */
const rockGeometry = (seed: number, detail = 2) => {
  const g = new THREE.IcosahedronGeometry(1, detail)
  const n = createNoise2D(seed)
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 1 + n(v.x * 1.6 + v.z, v.y * 1.6) * 0.28 + n(v.x * 4, v.z * 4 + v.y) * 0.08
    v.multiplyScalar(k)
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.25
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

export const Rocks = ({ terrain }: { terrain: Terrain }) => {
  const ref = useRef<THREE.InstancedMesh>(null)
  const rings = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => rockGeometry(7), [])
  const ringGeo = useMemo(() => new THREE.RingGeometry(1, 1.12, 48).rotateX(-Math.PI / 2), [])
  const version = useRef(-1)
  const born = useRef(new Map<number, number>())

  const rebuild = () => {
    const mesh = ref.current
    const ring = rings.current
    if (!mesh || !ring) return
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    const p = new THREE.Vector3()
    const e = new THREE.Euler()
    let u = 0
    const rocks = sim.rocks.slice(0, MAX_ROCKS)
    rocks.forEach((r, i) => {
      const [nx, ny, nz] = terrain.normal(r.x, r.z)
      // Tilt to the local ground and sink a little so the rock sits in the dust.
      e.set(Math.atan2(nz, ny) * 0.6, r.rot, -Math.atan2(nx, ny) * 0.6)
      q.setFromEuler(e)
      p.set(r.x, terrain.height(r.x, r.z) + r.h * 0.18, r.z)
      s.set(r.r, r.h, r.r * 0.85)
      mesh.setMatrixAt(i, m.compose(p, q, s))
      if (r.user) {
        if (!born.current.has(r.id)) born.current.set(r.id, performance.now())
        const k = r.r + 0.9
        ring.setMatrixAt(u++, m.compose(new THREE.Vector3(r.x, terrain.height(r.x, r.z) + 0.08, r.z), new THREE.Quaternion(), new THREE.Vector3(k, 1, k)))
      }
    })
    mesh.count = rocks.length
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    ring.count = u
    ring.instanceMatrix.needsUpdate = true
    ring.computeBoundingSphere()
  }

  useEffect(() => {
    version.current = -1
  }, [terrain])

  useFrame(({ clock }) => {
    if (version.current !== sim.version.rocks) {
      version.current = sim.version.rocks
      rebuild()
    }
    const mat = rings.current?.material as THREE.MeshBasicMaterial | undefined
    if (mat) mat.opacity = 0.55 + Math.sin(clock.elapsedTime * 4) * 0.25
  })

  return (
    <>
      <instancedMesh
        ref={ref}
        args={[geo, undefined, MAX_ROCKS]}
        castShadow
        receiveShadow
        userData={{ perc: 'rock' }}
        raycast={() => null}
        frustumCulled={false}
      >
        <meshStandardMaterial color="#6e3a25" roughness={0.88} metalness={0.02} flatShading />
      </instancedMesh>
      <instancedMesh ref={rings} args={[ringGeo, undefined, 64]} userData={{ perc: 'fx' }} raycast={() => null} frustumCulled={false}>
        <meshBasicMaterial color="#ff6a2b" transparent opacity={0.7} depthWrite={false} toneMapped={false} />
      </instancedMesh>
      <Pebbles terrain={terrain} />
    </>
  )
}

/** Decorative gravel. Too small to matter to the planner. */
const Pebbles = ({ terrain }: { terrain: Terrain }) => {
  const ref = useRef<THREE.InstancedMesh>(null)
  const geo = useMemo(() => rockGeometry(3, 1), [])
  useEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const rand = mulberry32(terrain.seed + 5)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    const range = SITE_SIZE * 0.5 + 40
    let n = 0
    for (let i = 0; i < PEBBLES * 3 && n < PEBBLES; i++) {
      const x = (rand() * 2 - 1) * range
      const z = (rand() * 2 - 1) * range
      if (Math.abs(x) > WORLD_SIZE / 2 || terrain.slopeDeg(x, z) > 30) continue
      // Cluster gravel where the noise says so.
      if (rand() > 0.35 + 0.65 * Math.abs(Math.sin(x * 0.07) * Math.cos(z * 0.05))) continue
      const s = 0.06 + Math.pow(rand(), 3) * 0.32
      e.set(rand() * 3, rand() * 6, rand() * 3)
      q.setFromEuler(e)
      m.compose(new THREE.Vector3(x, terrain.height(x, z) + s * 0.15, z), q, new THREE.Vector3(s, s * (0.5 + rand() * 0.5), s))
      mesh.setMatrixAt(n++, m)
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [terrain])
  return (
    <instancedMesh ref={ref} args={[geo, undefined, PEBBLES]} receiveShadow userData={{ perc: 'pebble' }} raycast={() => null}>
      <meshStandardMaterial color="#5a2e1f" roughness={0.95} flatShading />
    </instancedMesh>
  )
}
