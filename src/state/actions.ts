// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { sim, syncStore, toast, useUI } from './store'
import type { Vec2 } from '../sim/planner'

/** User-level commands. Rehearse and the dev hook call the same functions as the UI. */
export const actions = {
  setWaypoint(x: number, z: number) {
    const res = sim.setWaypoint(x, z)
    if (!res.ok) toast(res.message, 'alert')
    syncStore()
    return res
  },
  addRock(x: number, z: number, r?: number) {
    const res = sim.addRock(x, z, r)
    toast(res.ok ? (sim.replans && res.message === 'Replanned' ? 'Rock on route. A* replanned.' : res.message) : res.message, res.ok ? 'info' : 'warn')
    syncStore()
    return res
  },
  clickGround(x: number, z: number) {
    return useUI.getState().tool === 'rock' ? actions.addRock(x, z) : actions.setWaypoint(x, z)
  },
  startOrPause() {
    const s = sim.status
    const res = s === 'driving' || s === 'replanning' ? sim.pause() : s === 'paused' ? sim.resume() : sim.start()
    if (!res.ok) toast(res.message, 'warn')
    syncStore()
    return res
  },
  reset() {
    sim.reset()
    syncStore()
  },
  newSite(seed?: number) {
    const next = seed ?? Math.floor(1000 + Math.random() * 98000)
    sim.loadSite(next)
    const url = new URL(window.location.href)
    url.searchParams.set('site', String(next))
    window.history.replaceState(null, '', url)
    syncStore()
  },
  /** Point `dist` metres ahead of the rover along the remaining route. */
  pointOnRoute(dist: number): Vec2 | null {
    const p = sim.remainingPath()
    let acc = 0
    for (let i = 1; i < p.length; i++) {
      const seg = Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z)
      if (acc + seg >= dist) {
        const t = (dist - acc) / seg
        return { x: p[i - 1].x + (p[i].x - p[i - 1].x) * t, z: p[i - 1].z + (p[i].z - p[i - 1].z) * t }
      }
      acc += seg
    }
    return null
  },
  download(kind: 'csv' | 'json') {
    if (!sim.trace.length) {
      toast('No trace yet. Drive the rover first.', 'warn')
      return
    }
    const body = kind === 'csv' ? sim.traceCSV() : sim.traceJSON()
    const blob = new Blob([body], { type: kind === 'csv' ? 'text/csv' : 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `rover-trace-site${sim.seed}.${kind}`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  },
}
