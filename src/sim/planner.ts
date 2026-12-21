// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { CELL, GRID, ROCK_MARGIN, ROVER, SITE_SIZE } from './config'
import type { Rock, Terrain } from './terrain'

export type PlannerMode = 'slope' | 'distance'
export type Vec2 = { x: number; z: number }

export type PlanStats = {
  length: number
  maxSlope: number
  climb: number
  /** Estimated drive energy in watt-hours. */
  energyWh: number
}

export type PlanFailure = 'goal_blocked' | 'goal_outside' | 'start_outside' | 'unreachable'

export type PlanResult =
  | ({ ok: true; path: Vec2[]; expanded: number; ms: number; mode: PlannerMode } & PlanStats)
  | { ok: false; reason: PlanFailure; expanded: number; ms: number; mode: PlannerMode }

export const FAILURE_TEXT: Record<PlanFailure, string> = {
  goal_blocked: 'Waypoint is inside a hazard (rock clearance or slope above limit).',
  goal_outside: 'Waypoint is outside the drivable site.',
  start_outside: 'Rover is outside the drivable site.',
  unreachable: 'No safe route exists to that waypoint.',
}

const HALF = SITE_SIZE / 2
const SQRT2 = Math.SQRT2
/** Weight of the slope penalty in slope-aware mode. */
const SLOPE_WEIGHT = 2.6
/** Extra cost per metre of climbing in slope-aware mode. */
const CLIMB_WEIGHT = 1.8
/** Cells near (but outside) rock clearance carry a soft penalty. */
const NEAR_ROCK_BAND = 2.2

/** Drive energy model, shared with the rover battery so estimates match. */
export const ENERGY = {
  whPerMetre: 0.38,
  whPerMetreClimb: 2.1,
  capacityWh: 1600,
}

/**
 * Grid-based cost map: terrain slope is static, rock occupancy is dynamic.
 * Rock cells are inflated by the rover half-width plus a margin so the planner
 * can treat the rover as a point.
 */
export class CostGrid {
  readonly terrain: Terrain
  readonly slope = new Float32Array(GRID * GRID)
  readonly height = new Float32Array(GRID * GRID)
  /** 0 free, 1 inside rock clearance, 2 rock body. */
  readonly rock = new Uint8Array(GRID * GRID)
  /** Soft proximity penalty in [0, 1]. */
  readonly near = new Float32Array(GRID * GRID)

  constructor(terrain: Terrain, rocks: Rock[]) {
    this.terrain = terrain
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const { x, z } = this.center(i, j)
        const q = CELL * 0.45
        // Conservative: the steepest of five samples inside the cell.
        const s = Math.max(
          terrain.slopeDeg(x, z),
          terrain.slopeDeg(x + q, z + q),
          terrain.slopeDeg(x - q, z + q),
          terrain.slopeDeg(x + q, z - q),
          terrain.slopeDeg(x - q, z - q),
        )
        const k = j * GRID + i
        this.slope[k] = s
        this.height[k] = terrain.height(x, z)
      }
    }
    this.setRocks(rocks)
  }

  center(i: number, j: number): Vec2 {
    return { x: -HALF + (i + 0.5) * CELL, z: -HALF + (j + 0.5) * CELL }
  }

  cellOf(x: number, z: number) {
    return {
      i: Math.floor((x + HALF) / CELL),
      j: Math.floor((z + HALF) / CELL),
    }
  }

  inGrid(i: number, j: number) {
    return i >= 0 && j >= 0 && i < GRID && j < GRID
  }

  setRocks(rocks: Rock[]) {
    this.rock.fill(0)
    this.near.fill(0)
    for (const r of rocks) this.stampRock(r)
  }

  private stampRock(r: Rock) {
    const clear = r.r + ROVER.halfWidth + ROCK_MARGIN
    const reach = clear + NEAR_ROCK_BAND
    const c = this.cellOf(r.x, r.z)
    const span = Math.ceil(reach / CELL) + 1
    for (let j = c.j - span; j <= c.j + span; j++) {
      for (let i = c.i - span; i <= c.i + span; i++) {
        if (!this.inGrid(i, j)) continue
        const p = this.center(i, j)
        const d = Math.hypot(p.x - r.x, p.z - r.z)
        const k = j * GRID + i
        if (d <= r.r) this.rock[k] = 2
        else if (d <= clear) this.rock[k] = Math.max(this.rock[k], 1)
        else if (d <= reach) this.near[k] = Math.max(this.near[k], 1 - (d - clear) / NEAR_ROCK_BAND)
      }
    }
  }

  /** Hard constraint shared by both planner modes. */
  blocked(k: number) {
    return this.rock[k] > 0 || this.slope[k] > ROVER.maxSlopeDeg
  }

  /** Cost multiplier for entering cell k (>= 1, so the heuristic stays admissible). */
  multiplier(k: number, mode: PlannerMode) {
    if (mode === 'distance') return 1
    const s = this.slope[k] / ROVER.maxSlopeDeg
    return 1 + SLOPE_WEIGHT * s * s + this.near[k] * 0.8
  }

  /** Classify a point for perception/segmentation: 0 traversable, 1 caution, 2 hazard. */
  classify(x: number, z: number) {
    const { i, j } = this.cellOf(x, z)
    if (!this.inGrid(i, j)) return 2
    const k = j * GRID + i
    if (this.blocked(k)) return 2
    return this.slope[k] > ROVER.cautionSlopeDeg ? 1 : 0
  }
}

/** Minimal binary min-heap keyed by f-score. */
class Heap {
  private items: number[] = []
  private keys: number[] = []
  get size() {
    return this.items.length
  }
  push(item: number, key: number) {
    const a = this.items
    const k = this.keys
    a.push(item)
    k.push(key)
    let n = a.length - 1
    while (n > 0) {
      const p = (n - 1) >> 1
      if (k[p] <= k[n]) break
      ;[a[p], a[n]] = [a[n], a[p]]
      ;[k[p], k[n]] = [k[n], k[p]]
      n = p
    }
  }
  pop(): number {
    const a = this.items
    const k = this.keys
    const top = a[0]
    const lastI = a.pop()!
    const lastK = k.pop()!
    if (a.length > 0) {
      a[0] = lastI
      k[0] = lastK
      let n = 0
      for (;;) {
        const l = 2 * n + 1
        const r = l + 1
        let m = n
        if (l < a.length && k[l] < k[m]) m = l
        if (r < a.length && k[r] < k[m]) m = r
        if (m === n) break
        ;[a[m], a[n]] = [a[n], a[m]]
        ;[k[m], k[n]] = [k[n], k[m]]
        n = m
      }
    }
    return top
  }
}

const DIRS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
]

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/**
 * A* from the rover's current position to the goal.
 * Rocks and slopes above the limit are hard blocks; in slope mode the cost of a
 * move grows with slope, climbing and rock proximity.
 */
export const planPath = (grid: CostGrid, from: Vec2, to: Vec2, mode: PlannerMode): PlanResult => {
  const t0 = now()
  const s = grid.cellOf(from.x, from.z)
  const g0 = grid.cellOf(to.x, to.z)
  const fail = (reason: PlanFailure, expanded = 0): PlanResult => ({ ok: false, reason, expanded, ms: now() - t0, mode })

  if (!grid.inGrid(s.i, s.j)) return fail('start_outside')
  const margin = ROVER.halfLength + 1
  if (!grid.inGrid(g0.i, g0.j) || Math.abs(to.x) > HALF - margin || Math.abs(to.z) > HALF - margin) return fail('goal_outside')
  const goal = g0.j * GRID + g0.i
  if (grid.blocked(goal)) return fail('goal_blocked')

  const start = s.j * GRID + s.i
  // If the rover sits inside a clearance band (for example after manual driving),
  // allow it to leave: nearby cells that are not rock bodies stay passable.
  const escape = grid.blocked(start)
  const passable = (k: number, i: number, j: number) => {
    if (!grid.blocked(k)) return true
    if (!escape || grid.rock[k] === 2) return false
    return Math.max(Math.abs(i - s.i), Math.abs(j - s.j)) <= 3
  }

  const N = GRID * GRID
  const gScore = new Float32Array(N).fill(Infinity)
  const came = new Int32Array(N).fill(-1)
  const closed = new Uint8Array(N)
  const heap = new Heap()
  const h = (i: number, j: number) => {
    const dx = Math.abs(i - g0.i)
    const dz = Math.abs(j - g0.j)
    return (Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz)) * CELL
  }
  gScore[start] = 0
  heap.push(start, h(s.i, s.j))
  let expanded = 0

  while (heap.size > 0) {
    const cur = heap.pop()
    if (closed[cur]) continue
    closed[cur] = 1
    expanded++
    if (cur === goal) break
    const ci = cur % GRID
    const cj = (cur - ci) / GRID
    for (const [di, dj, step] of DIRS) {
      const ni = ci + di
      const nj = cj + dj
      if (!grid.inGrid(ni, nj)) continue
      const nk = nj * GRID + ni
      if (closed[nk] || !passable(nk, ni, nj)) continue
      // No corner cutting past a blocked cell on diagonal moves.
      if (di !== 0 && dj !== 0) {
        if (!passable(cj * GRID + ni, ni, cj) || !passable(nj * GRID + ci, ci, nj)) continue
      }
      let cost = step * CELL * grid.multiplier(nk, mode)
      if (mode === 'slope') cost += Math.max(0, grid.height[nk] - grid.height[cur]) * CLIMB_WEIGHT
      const ng = gScore[cur] + cost
      if (ng < gScore[nk]) {
        gScore[nk] = ng
        came[nk] = cur
        heap.push(nk, ng + h(ni, nj))
      }
    }
  }

  if (!closed[goal]) return fail('unreachable', expanded)

  const cells: number[] = []
  for (let k = goal; k !== -1; k = came[k]) cells.push(k)
  cells.reverse()

  const pts = cells.map((k) => grid.center(k % GRID, Math.floor(k / GRID)))
  pts[0] = { x: from.x, z: from.z }
  pts[pts.length - 1] = { x: to.x, z: to.z }
  const g = cells.map((k) => gScore[k])

  const path = smoothPath(grid, pts, g, mode, escape)
  return { ok: true, path, expanded, ms: now() - t0, mode, ...pathStats(grid, path) }
}

/** Integrated cost of a straight segment, or Infinity if it crosses a hard block. */
const lineCost = (grid: CostGrid, a: Vec2, b: Vec2, mode: PlannerMode, skipStartBlock: boolean) => {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const n = Math.max(1, Math.ceil(len / (CELL * 0.4)))
  let cost = 0
  let prevH = grid.terrain.height(a.x, a.z)
  for (let t = 1; t <= n; t++) {
    const x = a.x + ((b.x - a.x) * t) / n
    const z = a.z + ((b.z - a.z) * t) / n
    const { i, j } = grid.cellOf(x, z)
    if (!grid.inGrid(i, j)) return Infinity
    const k = j * GRID + i
    if (grid.blocked(k) && !(skipStartBlock && Math.hypot(x - a.x, z - a.z) < CELL * 3 && grid.rock[k] !== 2)) return Infinity
    cost += (len / n) * grid.multiplier(k, mode)
    const hh = grid.terrain.height(x, z)
    if (mode === 'slope') cost += Math.max(0, hh - prevH) * CLIMB_WEIGHT
    prevH = hh
  }
  return cost
}

/** String-pulling: take a shortcut only if it is no more expensive than the A* sub-path. */
const smoothPath = (grid: CostGrid, pts: Vec2[], g: number[], mode: PlannerMode, escape: boolean) => {
  if (pts.length <= 2) return pts
  const out: Vec2[] = [pts[0]]
  let a = 0
  while (a < pts.length - 1) {
    let best = a + 1
    for (let b = pts.length - 1; b > a + 1; b--) {
      const c = lineCost(grid, pts[a], pts[b], mode, escape && a === 0)
      if (c <= g[b] - g[a] + CELL * 0.75) {
        best = b
        break
      }
    }
    out.push(pts[best])
    a = best
  }
  return out
}

export const pathStats = (grid: CostGrid, path: Vec2[]): PlanStats => {
  let length = 0
  let climb = 0
  let maxSlope = 0
  for (let p = 1; p < path.length; p++) {
    const a = path[p - 1]
    const b = path[p]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    const n = Math.max(1, Math.ceil(len / 1))
    let prev = grid.terrain.height(a.x, a.z)
    for (let t = 1; t <= n; t++) {
      const x = a.x + ((b.x - a.x) * t) / n
      const z = a.z + ((b.z - a.z) * t) / n
      const hh = grid.terrain.height(x, z)
      length += Math.hypot(len / n, hh - prev)
      climb += Math.max(0, hh - prev)
      maxSlope = Math.max(maxSlope, grid.terrain.slopeDeg(x, z))
      prev = hh
    }
  }
  return { length, climb, maxSlope, energyWh: length * ENERGY.whPerMetre + climb * ENERGY.whPerMetreClimb }
}

/** Shortest distance from point p to segment ab. */
export const distToSegment = (p: Vec2, a: Vec2, b: Vec2) => {
  const vx = b.x - a.x
  const vz = b.z - a.z
  const l2 = vx * vx + vz * vz
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.z - a.z) * vz) / l2))
  return Math.hypot(p.x - (a.x + vx * t), p.z - (a.z + vz * t))
}
