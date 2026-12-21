// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { sim, syncStore, useUI } from '../state/store'
import { rehearsal } from '../state/rehearse'
import { Terrain } from './Terrain'
import { Rocks } from './Rocks'
import { Rover } from './Rover'
import { AltRoute, Reticle, Route, Tracks, Waypoint } from './Route'
import { AmbientDust, WheelDust } from './Dust'
import { CameraRig } from './CameraRig'
import { Renderer } from './Renderer'
import { SUN_DIR, skyMaterial } from './materials'

const FOG = '#b9805a'

/** Steps the simulation before anything renders and pushes UI snapshots at ~10 Hz. */
const SimDriver = () => {
  const acc = useRef(0)
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.1)
    rehearsal.tick(d)
    // Fixed sub-steps keep the controller stable on slow frames.
    const n = Math.ceil(d / (1 / 60))
    for (let i = 0; i < n; i++) sim.step(d / n)
    acc.current += d
    if (acc.current > 0.1) {
      acc.current = 0
      syncStore()
    }
  }, -1)
  return null
}

const Sky = () => {
  const mat = useMemo(() => skyMaterial(), [])
  return (
    <mesh material={mat} userData={{ perc: 'sky' }} raycast={() => null} frustumCulled={false} renderOrder={-1}>
      <sphereGeometry args={[1000, 48, 24]} />
    </mesh>
  )
}

const World = () => {
  const seed = useUI((s) => s.snap.seed)
  // Terrain object is rebuilt by the sim on a new site; key the meshes on the seed.
  const terrain = useMemo(() => sim.terrain, [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group key={seed}>
      <Terrain data={terrain} />
      <Rocks terrain={terrain} />
      <Tracks terrain={terrain} />
      <Route terrain={terrain} />
      <AltRoute terrain={terrain} />
      <Waypoint terrain={terrain} />
      <Reticle terrain={terrain} />
    </group>
  )
}

export const Scene = () => (
  <Canvas
    shadows
    dpr={[1, 2]}
    gl={{ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
    camera={{ fov: 48, near: 0.1, far: 2600 }}
    onCreated={({ gl, scene }) => {
      gl.toneMapping = THREE.ACESFilmicToneMapping
      gl.toneMappingExposure = 1.05
      gl.shadowMap.type = THREE.PCFSoftShadowMap
      scene.fog = new THREE.FogExp2(FOG, 0.0042)
      if (import.meta.env.DEV) (window as unknown as { __three: unknown }).__three = { gl, scene }
    }}
  >
    <SimDriver />
    <Sky />
    <Sun />
    <World />
    <Rover />
    <WheelDust />
    <AmbientDust />
    <CameraRig />
    <Renderer />
  </Canvas>
)

/** Sun light that follows the rover so the shadow map stays sharp around it. */
const Sun = () => {
  const light = useRef<THREE.DirectionalLight>(null)
  useFrame(() => {
    const l = light.current
    if (!l) return
    const r = sim.rover
    l.position.set(r.x + SUN_DIR.x * 90, r.y + SUN_DIR.y * 90, r.z + SUN_DIR.z * 90)
    l.target.position.set(r.x, r.y, r.z)
    l.target.updateMatrixWorld()
  })
  return (
    <>
      <directionalLight
        ref={light}
        intensity={3.1}
        color="#fff1e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
        shadow-camera-left={-42}
        shadow-camera-right={42}
        shadow-camera-top={42}
        shadow-camera-bottom={-42}
        shadow-camera-near={10}
        shadow-camera-far={220}
      />
      <hemisphereLight args={['#e8b48c', '#4a2417', 0.85]} />
    </>
  )
}

