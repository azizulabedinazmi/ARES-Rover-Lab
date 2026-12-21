// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { actions } from './actions'
import { planPath } from '../sim/planner'
import { inSite } from '../sim/terrain'
import { sim, syncStore, useUI, type CameraMode, type Perception } from './store'

/** Total length of the scripted walkthrough, in seconds. */
export const REHEARSE_LENGTH = 72

type Step = { at: number; caption: string; run: () => void }

const cam = (c: CameraMode) => useUI.getState().set({ camera: c })
const perc = (p: Perception) => useUI.getState().set({ perception: p })

/** Choose a reachable waypoint 85–105 m away so the drive fills the sequence. */
const pickGoal = (): { x: number; z: number; score: number } | null => {
  const r = sim.rover
  let best = null as { x: number; z: number; score: number } | null
  for (let d = 90; d >= 60; d -= 6) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      const x = r.x + Math.cos(a) * d
      const z = r.z + Math.sin(a) * d
      if (!inSite(x, z)) continue
      const from = { x: r.x, z: r.z }
      const ps = planPath(sim.grid, from, { x, z }, 'slope')
      if (!ps.ok || ps.length > 100 || ps.length < 70) continue
      const pd = planPath(sim.grid, from, { x, z }, 'distance')
      // Prefer routes where the two planners disagree: they make a better story.
      const diff = pd.ok ? Math.abs(pd.length - ps.length) + Math.abs(pd.climb - ps.climb) * 4 : 0
      const score = Math.min(diff, 25) - Math.abs(ps.length - 85) * 0.5
      if (!best || score > best.score) best = { x, z, score }
    }
    if (best) break
  }
  return best
}

const steps: Step[] = [
  {
    at: 0,
    caption: 'Site survey · procedural terrain',
    run: () => {
      sim.setMode('auto')
      sim.setPlannerMode('slope')
      actions.reset()
      useUI.getState().set({ compare: false, tool: 'waypoint' })
      cam('cinematic')
      perc('detect')
    },
  },
  {
    at: 6,
    caption: 'Waypoint selected · slope-weighted A* route',
    run: () => {
      cam('top')
      const g = pickGoal()
      if (g) actions.setWaypoint(g.x, g.z)
    },
  },
  { at: 11, caption: 'Compare: slope-weighted vs distance-only', run: () => useUI.getState().set({ compare: true }) },
  {
    at: 16,
    caption: 'Autonomous drive engaged',
    run: () => {
      useUI.getState().set({ compare: false })
      sim.start()
      cam('chase')
    },
  },
  { at: 22, caption: 'Rover Cam · rock detection (simulated)', run: () => perc('detect') },
  { at: 28, caption: 'Rover Cam · terrain segmentation from the cost map', run: () => perc('segment') },
  { at: 34, caption: 'Rover Cam · depth from scene geometry', run: () => perc('depth') },
  {
    at: 40,
    caption: 'New obstacle dropped on the active route',
    run: () => {
      perc('detect')
      cam('orbit')
      const p = actions.pointOnRoute(15) ?? actions.pointOnRoute(9)
      if (p) actions.addRock(p.x, p.z, 1.4)
    },
  },
  { at: 45, caption: 'Live A* replan from current position', run: () => cam('top') },
  { at: 52, caption: 'Following the detour', run: () => cam('chase') },
  { at: 62, caption: 'Traverse summary', run: () => cam('cinematic') },
]

class Rehearsal {
  private t = 0
  private next = 0
  private countdown = 0

  start() {
    this.t = 0
    this.next = 0
    this.countdown = 3
    useUI.getState().set({ rehearse: { phase: 'countdown', t: 0, caption: 'Rehearsal starting', countdown: 3 } })
  }

  stop(reason = 'Rehearsal stopped.') {
    if (useUI.getState().rehearse.phase === 'off') return
    useUI.getState().set({ rehearse: { phase: 'off', t: 0, caption: '', countdown: 0 } })
    sim.emit('info', reason)
    syncStore()
  }

  get active() {
    return useUI.getState().rehearse.phase !== 'off'
  }

  tick(dt: number) {
    const phase = useUI.getState().rehearse.phase
    if (phase === 'off') return
    if (phase === 'countdown') {
      this.countdown -= dt
      if (this.countdown <= 0) {
        useUI.getState().set({ rehearse: { phase: 'running', t: 0, caption: steps[0].caption, countdown: 0 } })
      } else {
        const c = Math.ceil(this.countdown)
        if (c !== useUI.getState().rehearse.countdown) {
          useUI.getState().set({ rehearse: { phase: 'countdown', t: 0, caption: 'Rehearsal starting', countdown: c } })
        }
      }
      return
    }
    this.t += dt
    let caption = useUI.getState().rehearse.caption
    while (this.next < steps.length && this.t >= steps[this.next].at) {
      const s = steps[this.next++]
      caption = s.caption
      s.run()
    }
    if (this.t >= REHEARSE_LENGTH) {
      this.stop(sim.status === 'arrived' ? 'Rehearsal complete. Waypoint reached.' : 'Rehearsal complete.')
      return
    }
    // Throttle store writes to ~10 Hz.
    if (Math.floor(this.t * 10) !== Math.floor((this.t - dt) * 10) || caption !== useUI.getState().rehearse.caption) {
      useUI.getState().set({ rehearse: { phase: 'running', t: this.t, caption, countdown: 0 } })
    }
  }
}

export const rehearsal = new Rehearsal()
