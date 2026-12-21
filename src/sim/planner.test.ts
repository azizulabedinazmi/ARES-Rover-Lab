// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { describe, expect, it } from 'vitest'
import { CELL, ROCK_MARGIN, ROVER } from './config'
import { Sim } from './engine'
import { CostGrid, distToSegment, planPath, type Vec2 } from './planner'
import type { Rock, Terrain } from './terrain'

/** Flat analytic terrain with an optional steep ridge, independent of noise. */
const flatTerrain = (ridge = false): Terrain => {
  const height = (x: number, z: number) => (ridge && Math.abs(x) < 12 && z > -15 ? (12 - Math.abs(x)) * 0.32 : 0)
  const e = 0.3
  const normal = (x: number, z: number): [number, number, number] => {
    const dx = height(x + e, z) - height(x - e, z)
    const dz = height(x, z + e) - height(x, z - e)
    const l = Math.hypot(dx, 2 * e, dz)
    return [-dx / l, (2 * e) / l, -dz / l]
  }
  return {
    seed: 0,
    height,
    normal,
    slopeDeg: (x, z) => (Math.acos(normal(x, z)[1]) * 180) / Math.PI,
    wallFactor: () => 0,
    craters: [],
    mounds: [],
    rocks: [],
    start: { x: -40, z: 0, heading: Math.PI / 2 },
  }
}

const rock = (id: number, x: number, z: number, r = 1.2): Rock => ({ id, x, z, r, h: r, rot: 0, user: true })

const minClearance = (path: Vec2[], rocks: Rock[]) => {
  let m = Infinity
  for (const k of rocks) for (let i = 1; i < path.length; i++) m = Math.min(m, distToSegment(k, path[i - 1], path[i]) - k.r)
  return m
}

describe('A* planner', () => {
  it('plans a near-straight route on open ground', () => {
    const g = new CostGrid(flatTerrain(), [])
    const res = planPath(g, { x: -40, z: 0 }, { x: 40, z: 0 }, 'slope')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.length).toBeLessThan(80 + CELL)
    expect(res.path.length).toBeLessThanOrEqual(3)
  })

  it('detours around a rock on the straight line, keeping clearance', () => {
    const rocks = [rock(1, 0, 0, 2)]
    const g = new CostGrid(flatTerrain(), rocks)
    const res = planPath(g, { x: -40, z: 0 }, { x: 40, z: 0 }, 'distance')
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.length).toBeGreaterThan(80)
    expect(minClearance(res.path, rocks)).toBeGreaterThan(ROVER.halfWidth)
  })

  it('reports a blocked goal inside rock clearance', () => {
    const g = new CostGrid(flatTerrain(), [rock(1, 20, 0, 1.5)])
    const res = planPath(g, { x: -40, z: 0 }, { x: 20 + 1.5 + ROVER.halfWidth * 0.5, z: 0 }, 'slope')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toBe('goal_blocked')
  })

  it('reports an unreachable goal fully ringed by rocks', () => {
    const ring: Rock[] = []
    for (let a = 0; a < Math.PI * 2; a += 0.18) ring.push(rock(ring.length + 1, 30 + Math.cos(a) * 9, Math.sin(a) * 9, 1.4))
    const g = new CostGrid(flatTerrain(), ring)
    const res = planPath(g, { x: -40, z: 0 }, { x: 30, z: 0 }, 'slope')
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toBe('unreachable')
  })

  it('slope-weighted route avoids a steep ridge that distance-only crosses', () => {
    const g = new CostGrid(flatTerrain(true), [])
    const from = { x: -30, z: 10 }
    const to = { x: 30, z: 10 }
    const dist = planPath(g, from, to, 'distance')
    const slope = planPath(g, from, to, 'slope')
    expect(dist.ok && slope.ok).toBe(true)
    if (!dist.ok || !slope.ok) return
    expect(slope.maxSlope).toBeLessThan(dist.maxSlope)
    expect(slope.climb).toBeLessThan(dist.climb)
    expect(dist.length).toBeLessThan(slope.length)
  })

  it('never crosses slopes above the hard limit in either mode', () => {
    const g = new CostGrid(flatTerrain(true), [])
    for (const mode of ['distance', 'slope'] as const) {
      const res = planPath(g, { x: -30, z: 10 }, { x: 30, z: 10 }, mode)
      expect(res.ok).toBe(true)
      if (res.ok) expect(res.maxSlope).toBeLessThanOrEqual(ROVER.maxSlopeDeg + 1)
    }
  })
})

describe('Sim mission loop', () => {
  const drive = (sim: Sim, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 30) sim.step(1 / 30)
  }

  const findGoal = (sim: Sim, dist: number) => {
    const r = sim.rover
    for (let a = 0; a < Math.PI * 2; a += 0.2) {
      const x = r.x + Math.cos(a) * dist
      const z = r.z + Math.sin(a) * dist
      const res = sim.setWaypoint(x, z)
      if (res.ok && sim.plan?.ok && sim.plan.length < dist * 1.4) return { x, z }
    }
    throw new Error('no goal found')
  }

  it('drives to a waypoint by following the planned route', () => {
    const sim = new Sim(4217)
    const goal = findGoal(sim, 45)
    expect(sim.start().ok).toBe(true)
    drive(sim, 120)
    expect(sim.status).toBe('arrived')
    expect(Math.hypot(sim.rover.x - goal.x, sim.rover.z - goal.z)).toBeLessThan(1.5)
    expect(sim.batteryPct()).toBeLessThan(92)
  })

  it('replans from the current position when a rock lands on the route', () => {
    const sim = new Sim(4217)
    findGoal(sim, 60)
    sim.start()
    drive(sim, 6)
    const before = sim.remainingPath()
    // Drop a rock on the route ~12 m ahead of the rover.
    let acc = 0
    let target: Vec2 = before[before.length - 1]
    for (let i = 1; i < before.length; i++) {
      const seg = Math.hypot(before[i].x - before[i - 1].x, before[i].z - before[i - 1].z)
      if (acc + seg >= 12) {
        const t = (12 - acc) / seg
        target = { x: before[i - 1].x + (before[i].x - before[i - 1].x) * t, z: before[i - 1].z + (before[i].z - before[i - 1].z) * t }
        break
      }
      acc += seg
    }
    const res = sim.addRock(target.x, target.z, 1.2)
    expect(res.ok).toBe(true)
    expect(sim.replans).toBe(1)
    const after = sim.remainingPath()
    expect(after[0].x).toBeCloseTo(sim.rover.x, 5)
    const placed = sim.rocks[sim.rocks.length - 1]
    expect(minClearance(after, [placed])).toBeGreaterThan(ROVER.halfWidth + ROCK_MARGIN * 0.5)
    drive(sim, 150)
    expect(sim.status).toBe('arrived')
    // The rover hull never touched the rock.
    const closest = Math.min(...sim.trace.map((p) => Math.hypot(p.x - placed.x, p.z - placed.z)))
    expect(closest).toBeGreaterThan(placed.r + ROVER.halfWidth * 0.8)
  })

  it('refuses rocks dropped on the rover', () => {
    const sim = new Sim(4217)
    expect(sim.addRock(sim.rover.x + 1, sim.rover.z).ok).toBe(false)
  })
})
