// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { create } from 'zustand'
import { Sim, type DriveMode, type LogEntry, type ObstacleAlert, type Status } from '../sim/engine'
import type { PlannerMode, Vec2 } from '../sim/planner'

const seedFromUrl = () => {
  if (typeof window === 'undefined') return 4217
  const s = Number(new URLSearchParams(window.location.search).get('site'))
  return Number.isFinite(s) && s > 0 ? Math.floor(s) : 4217
}

/** The single simulation instance. Scene and UI read it; only commands mutate it. */
export const sim = new Sim(seedFromUrl())

export type CameraMode = 'orbit' | 'chase' | 'cinematic' | 'top'
export type Perception = 'detect' | 'segment' | 'depth'
export type Tool = 'waypoint' | 'rock'

export type RouteSummary = {
  ok: boolean
  mode: PlannerMode
  length: number
  maxSlope: number
  climb: number
  energyWh: number
  expanded: number
  ms: number
  reason?: string
} | null

export type Snapshot = {
  status: Status
  mode: DriveMode
  planner: PlannerMode
  x: number
  z: number
  y: number
  heading: number
  speed: number
  distance: number
  battery: number
  powerW: number
  pitch: number
  roll: number
  progress: number
  remaining: number
  missionTime: number
  replans: number
  alert: ObstacleAlert
  waypoint: Vec2 | null
  plan: RouteSummary
  alt: RouteSummary
  userRocks: number
  seed: number
  traceLen: number
}

export type Detection = {
  id: number
  x: number
  y: number
  w: number
  h: number
  dist: number
  onRoute: boolean
  user: boolean
}

export type RehearsePhase = 'off' | 'countdown' | 'running'

type UIState = {
  snap: Snapshot
  log: LogEntry[]
  camera: CameraMode
  perception: Perception
  tool: Tool
  compare: boolean
  detections: Detection[]
  rehearse: { phase: RehearsePhase; t: number; caption: string; countdown: number }
  panels: { cam: boolean; map: boolean; log: boolean }
  toast: { id: number; text: string; level: 'info' | 'warn' | 'alert' | 'ok' } | null
  set: (p: Partial<Omit<UIState, 'set'>>) => void
  togglePanel: (k: keyof UIState['panels']) => void
}

const summarize = (p: Sim['plan']): RouteSummary => {
  if (!p) return null
  if (!p.ok) return { ok: false, mode: p.mode, length: 0, maxSlope: 0, climb: 0, energyWh: 0, expanded: p.expanded, ms: p.ms, reason: p.reason }
  return { ok: true, mode: p.mode, length: p.length, maxSlope: p.maxSlope, climb: p.climb, energyWh: p.energyWh, expanded: p.expanded, ms: p.ms }
}

export const takeSnapshot = (): Snapshot => {
  const r = sim.rover
  return {
    status: sim.status,
    mode: sim.mode,
    planner: sim.plannerMode,
    x: r.x,
    z: r.z,
    y: r.y,
    heading: r.heading,
    speed: r.speed,
    distance: r.distance,
    battery: sim.batteryPct(),
    powerW: r.powerW,
    pitch: r.pitch,
    roll: r.roll,
    progress: sim.progress(),
    remaining: sim.remainingLength(),
    missionTime: sim.missionTime,
    replans: sim.replans,
    alert: sim.alert,
    waypoint: sim.waypoint,
    plan: summarize(sim.plan),
    alt: summarize(sim.alt),
    userRocks: sim.rocks.filter((k) => k.user).length,
    seed: sim.seed,
    traceLen: sim.trace.length,
  }
}

export const useUI = create<UIState>((set) => ({
  snap: takeSnapshot(),
  log: [...sim.log],
  camera: 'orbit',
  perception: 'detect',
  tool: 'waypoint',
  compare: false,
  detections: [],
  rehearse: { phase: 'off', t: 0, caption: '', countdown: 0 },
  panels: { cam: true, map: true, log: true },
  toast: null,
  set: (p) => set(p),
  togglePanel: (k) => set((s) => ({ panels: { ...s.panels, [k]: !s.panels[k] } })),
}))

let toastId = 0
export const toast = (text: string, level: 'info' | 'warn' | 'alert' | 'ok' = 'info') =>
  useUI.getState().set({ toast: { id: ++toastId, text, level } })

let lastLog = -1
/** Copy sim state into the React store (called ~10×/s from the render loop). */
export const syncStore = () => {
  const patch: Partial<UIState> = { snap: takeSnapshot() }
  if (sim.version.log !== lastLog) {
    lastLog = sim.version.log
    patch.log = sim.log.slice(-60)
  }
  useUI.getState().set(patch)
}
