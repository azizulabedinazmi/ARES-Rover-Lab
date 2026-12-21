// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { createNoise2D, mulberry32, smoothstep, clamp } from './noise'
import { SITE_SIZE, ROVER } from './config'

export type Rock = {
  id: number
  x: number
  z: number
  /** Footprint radius in metres. */
  r: number
  /** Height above ground in metres. */
  h: number
  rot: number
  user: boolean
}

export type Crater = { x: number; z: number; radius: number; depth: number }
export type Mound = { x: number; z: number; radius: number; height: number }

export type Terrain = {
  seed: number
  height: (x: number, z: number) => number
  slopeDeg: (x: number, z: number) => number
  normal: (x: number, z: number) => [number, number, number]
  /** Rim index in [0, 1]: 1 means outer canyon wall, used for strata colouring. */
  wallFactor: (x: number, z: number) => number
  craters: Crater[]
  mounds: Mound[]
  rocks: Rock[]
  start: { x: number; z: number; heading: number }
}

const HALF = SITE_SIZE / 2

/** Stepped terraces, giving the layered mesa look of the canyon walls. */
const terrace = (h: number, step: number) => {
  const k = Math.floor(h / step)
  const f = h / step - k
  return (k + smoothstep(0.42, 0.62, f)) * step
}

export const createTerrain = (seed: number): Terrain => {
  const n1 = createNoise2D(seed)
  const n2 = createNoise2D(seed + 101)
  const n3 = createNoise2D(seed + 202)
  const rand = mulberry32(seed * 7919 + 13)

  const fbm = (n: (x: number, y: number) => number, x: number, z: number, oct: number) => {
    let a = 0.5
    let f = 1
    let s = 0
    for (let i = 0; i < oct; i++) {
      s += a * n(x * f, z * f)
      f *= 2.03
      a *= 0.5
    }
    return s
  }

  // Craters and mounds give the planner real slope trade-offs.
  const craters: Crater[] = []
  for (let i = 0; i < 9; i++) {
    const radius = 7 + rand() * 15
    craters.push({
      x: (rand() * 2 - 1) * (HALF - 30),
      z: (rand() * 2 - 1) * (HALF - 30),
      radius,
      depth: radius * (0.22 + rand() * 0.12),
    })
  }
  const mounds: Mound[] = []
  for (let i = 0; i < 6; i++) {
    mounds.push({
      x: (rand() * 2 - 1) * (HALF - 35),
      z: (rand() * 2 - 1) * (HALF - 35),
      radius: 12 + rand() * 16,
      height: 4 + rand() * 7,
    })
  }

  const wallFactor = (x: number, z: number) => {
    const warp = n2(x / 60, z / 60) * 14 + n3(x / 18, z / 18) * 4
    const edge = Math.max(Math.abs(x), Math.abs(z)) + warp
    return smoothstep(HALF + 4, HALF + 70, edge)
  }

  const height = (x: number, z: number) => {
    let h = fbm(n1, x / 95, z / 95, 3) * 3.6 + fbm(n2, x / 26, z / 26, 3) * 1.1 + n3(x / 5.5, z / 5.5) * 0.12

    // Wind-sculpted ripples in the low ground.
    const ripple = Math.sin((x * 0.82 + z * 0.57) / 2.6 + n2(x / 14, z / 14) * 3)
    h += ripple * 0.09 * smoothstep(-0.2, 0.4, n3(x / 40, z / 40))

    for (const m of mounds) {
      const d2 = ((x - m.x) ** 2 + (z - m.z) ** 2) / (m.radius * m.radius)
      if (d2 < 9) h += m.height * Math.exp(-d2 * 1.6)
    }
    for (const c of craters) {
      const d = Math.hypot(x - c.x, z - c.z) / c.radius
      if (d < 2.2) {
        const bowl = d < 1 ? c.depth * (d * d - 1) : 0
        const rim = c.depth * 0.42 * Math.exp(-(((d - 1) / 0.24) ** 2))
        h += bowl + rim
      }
    }

    // Layered canyon walls ringing the site.
    const w = wallFactor(x, z)
    if (w > 0) {
      const wall = terrace(w * 58 + n1(x / 30, z / 30) * 3, 6.5)
      h += wall * (0.6 + 0.4 * w)
    }
    return h
  }

  const e = 0.6
  const normal = (x: number, z: number): [number, number, number] => {
    const dx = height(x + e, z) - height(x - e, z)
    const dz = height(x, z + e) - height(x, z - e)
    const nx = -dx
    const ny = 2 * e
    const nz = -dz
    const l = Math.hypot(nx, ny, nz)
    return [nx / l, ny / l, nz / l]
  }
  const slopeDeg = (x: number, z: number) => (Math.acos(clamp(normal(x, z)[1], -1, 1)) * 180) / Math.PI

  // Start on a flat patch near the north-west of the site.
  let start = { x: -92, z: 88, heading: 0 }
  let best = Infinity
  for (let i = 0; i < 160; i++) {
    const x = -92 + (rand() * 2 - 1) * 22
    const z = 88 + (rand() * 2 - 1) * 22
    const s = slopeDeg(x, z) + slopeDeg(x + 3, z) + slopeDeg(x - 3, z) + slopeDeg(x, z + 3) + slopeDeg(x, z - 3)
    if (s < best) {
      best = s
      start = { x, z, heading: Math.atan2(-x, -z) }
    }
  }

  // Natural rock field.
  const rocks: Rock[] = []
  let tries = 0
  while (rocks.length < 78 && tries < 6000) {
    tries++
    const x = (rand() * 2 - 1) * (HALF - 8)
    const z = (rand() * 2 - 1) * (HALF - 8)
    if (Math.hypot(x - start.x, z - start.z) < 12) continue
    if (slopeDeg(x, z) > 17) continue
    const r = 0.45 + Math.pow(rand(), 2.2) * 1.5
    if (rocks.some((k) => Math.hypot(k.x - x, k.z - z) < k.r + r + 3.2)) continue
    rocks.push({ id: rocks.length + 1, x, z, r, h: r * (0.7 + rand() * 0.5), rot: rand() * Math.PI * 2, user: false })
  }

  return { seed, height, slopeDeg, normal, wallFactor, craters, mounds, rocks, start }
}

/** Is a world point inside the drivable site (with a margin for the rover)? */
export const inSite = (x: number, z: number, margin = ROVER.halfLength + 1) =>
  Math.abs(x) <= HALF - margin && Math.abs(z) <= HALF - margin
