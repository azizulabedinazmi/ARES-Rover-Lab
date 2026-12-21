// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { ROVER } from './config'
import type { Terrain } from './terrain'

/** Kinematic + suspension state of the six-wheeled rover. */
export type RoverState = {
  x: number
  z: number
  y: number
  /** Yaw in radians. Forward vector is (sin h, cos h) in the XZ plane. */
  heading: number
  speed: number
  yawRate: number
  pitch: number
  roll: number
  /** Accumulated wheel rotation in radians. */
  wheelSpin: number
  /** Per-wheel ground contact heights (world Y), order: +X side F/M/R then -X side F/M/R. */
  wheelY: number[]
  /** Rocker and bogie arm angles per side [+X, -X] relative to the body. */
  rocker: [number, number]
  bogie: [number, number]
  distance: number
  batteryWh: number
  powerW: number
}

export const WHEEL_OFFSETS: [number, number][] = [
  [ROVER.track, ROVER.wheelBase],
  [ROVER.track, 0],
  [ROVER.track, -ROVER.wheelBase],
  [-ROVER.track, ROVER.wheelBase],
  [-ROVER.track, 0],
  [-ROVER.track, -ROVER.wheelBase],
]

export const localToWorld = (x: number, z: number, heading: number, lx: number, lz: number) => {
  const c = Math.cos(heading)
  const s = Math.sin(heading)
  return { x: x + lx * c + lz * s, z: z - lx * s + lz * c }
}

export const createRover = (terrain: Terrain, capacityWh: number): RoverState => {
  const r: RoverState = {
    x: terrain.start.x,
    z: terrain.start.z,
    y: 0,
    heading: terrain.start.heading,
    speed: 0,
    yawRate: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    wheelY: [0, 0, 0, 0, 0, 0],
    rocker: [0, 0],
    bogie: [0, 0],
    distance: 0,
    batteryWh: capacityWh * 0.92,
    powerW: 0,
  }
  updatePose(r, terrain, 1)
  return r
}

/**
 * Places each wheel on the ground and derives body pose through a simplified
 * rocker-bogie: the bogie pivot averages the middle and rear wheels, the rocker
 * averages the front wheel and the bogie pivot, and a differential couples the sides.
 */
export const updatePose = (r: RoverState, terrain: Terrain, blend: number) => {
  for (let w = 0; w < 6; w++) {
    const [lx, lz] = WHEEL_OFFSETS[w]
    const p = localToWorld(r.x, r.z, r.heading, lx, lz)
    r.wheelY[w] = terrain.height(p.x, p.z)
  }
  const side = (o: number) => {
    const f = r.wheelY[o]
    const m = r.wheelY[o + 1]
    const b = r.wheelY[o + 2]
    const bogiePivot = (m + b) / 2
    const rockerPivot = (f + bogiePivot) / 2
    return { f, m, b, bogiePivot, rockerPivot }
  }
  const L = side(0)
  const R = side(3)
  const front = (L.f + R.f) / 2
  const rear = (L.b + R.b) / 2
  const pitch = Math.atan2(front - rear, 2 * ROVER.wheelBase)
  const roll = Math.atan2(L.rockerPivot - R.rockerPivot, 2 * ROVER.track)
  const y = (L.rockerPivot + R.rockerPivot) / 2 + ROVER.wheelRadius + ROVER.clearance

  r.pitch += (pitch - r.pitch) * blend
  r.roll += (roll - r.roll) * blend
  r.y += (y - r.y) * blend
  const arm = (s: typeof L) => [
    Math.atan2(s.f - s.bogiePivot, 1.5 * ROVER.wheelBase) - pitch,
    Math.atan2(s.m - s.b, ROVER.wheelBase) - pitch,
  ]
  const [lr, lb] = arm(L)
  const [rr, rb] = arm(R)
  r.rocker = [r.rocker[0] + (lr - r.rocker[0]) * blend, r.rocker[1] + (rr - r.rocker[1]) * blend]
  r.bogie = [r.bogie[0] + (lb - r.bogie[0]) * blend, r.bogie[1] + (rb - r.bogie[1]) * blend]
}
