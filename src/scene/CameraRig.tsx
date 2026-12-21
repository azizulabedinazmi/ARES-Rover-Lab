// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { OrbitControls as OrbitImpl } from 'three-stdlib'
import { sim, useUI } from '../state/store'

const _target = new THREE.Vector3()
const _desired = new THREE.Vector3()
const _look = new THREE.Vector3()

/**
 * Orbit: user-controlled, target follows the rover.
 * Chase: behind and above, smoothed.
 * Cinematic: slow automatic orbit for recordings.
 * Top: overhead survey view for watching the planner.
 */
export const CameraRig = () => {
  const mode = useUI((s) => s.camera)
  const controls = useRef<OrbitImpl>(null)
  const { camera } = useThree()
  const lastRover = useRef(new THREE.Vector3())
  const lookAt = useRef(new THREE.Vector3())
  const angle = useRef(0)

  useEffect(() => {
    const r = sim.rover
    lastRover.current.set(r.x, r.y, r.z)
    if (mode === 'orbit' && controls.current) {
      controls.current.target.set(r.x, r.y, r.z)
      controls.current.update()
    }
    if (mode === 'cinematic') angle.current = Math.atan2(camera.position.x - r.x, camera.position.z - r.z)
  }, [mode, camera])

  // Initial framing: pull back on tall, narrow (phone) screens so the rover fits.
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height))
  useEffect(() => {
    const r = sim.rover
    const k = THREE.MathUtils.clamp(1.1 / aspect, 1, 2.2)
    camera.position.set(r.x - Math.sin(r.heading) * 14 * k + 6, r.y + 7 * k, r.z - Math.cos(r.heading) * 14 * k)
    lookAt.current.set(r.x, r.y, r.z)
    camera.lookAt(lookAt.current)
  }, [camera]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => {
    dt = Math.min(dt, 0.05)
    const r = sim.rover
    _target.set(r.x, r.y + 0.4, r.z)
    const fx = Math.sin(r.heading)
    const fz = Math.cos(r.heading)

    if (mode === 'orbit') {
      const c = controls.current
      if (!c) return
      // Carry the camera along with the rover so orbiting stays relative to it.
      const delta = _desired.copy(_target).sub(lastRover.current)
      if (delta.lengthSq() > 400) delta.set(0, 0, 0)
      camera.position.add(delta)
      c.target.add(delta)
      c.target.lerp(_target, 1 - Math.exp(-dt * 3))
      lastRover.current.copy(_target)
      c.update()
      return
    }

    lastRover.current.copy(_target)
    let k = 3
    if (mode === 'chase') {
      _desired.set(r.x - fx * 9.5, r.y + 3.8, r.z - fz * 9.5)
      _look.set(r.x + fx * 6, r.y + 0.6, r.z + fz * 6)
      k = 2.4
    } else if (mode === 'cinematic') {
      angle.current += dt * 0.12
      const rad = 15 + Math.sin(angle.current * 0.7) * 4
      _desired.set(r.x + Math.sin(angle.current) * rad, r.y + 3 + Math.sin(angle.current * 0.5) * 2.2, r.z + Math.cos(angle.current) * rad)
      _look.copy(_target)
      k = 1.6
    } else {
      // Top: high oblique survey framing the remaining route.
      const goal = sim.waypoint
      const cx = goal ? (r.x + goal.x) / 2 : r.x
      const cz = goal ? (r.z + goal.z) / 2 : r.z
      const span = goal ? Math.hypot(goal.x - r.x, goal.z - r.z) : 30
      const h = THREE.MathUtils.clamp(span * 0.95, 40, 130)
      _desired.set(cx, r.y + h, cz + h * 0.28)
      _look.set(cx, r.y, cz)
      k = 1.8
    }
    const a = 1 - Math.exp(-dt * k)
    camera.position.lerp(_desired, a)
    // Never dip below the terrain.
    const ground = sim.terrain.height(camera.position.x, camera.position.z) + 1.2
    if (camera.position.y < ground) camera.position.y = ground
    lookAt.current.lerp(_look, a * 1.4)
    camera.lookAt(lookAt.current)
  })

  return (
    <OrbitControls
      ref={controls}
      enabled={mode === 'orbit'}
      enableDamping
      dampingFactor={0.08}
      minDistance={4}
      maxDistance={160}
      maxPolarAngle={Math.PI * 0.48}
      makeDefault
    />
  )
}
