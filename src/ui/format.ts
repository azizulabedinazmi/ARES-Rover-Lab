// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import type { Status } from '../sim/engine'

export const STATUS_TEXT: Record<Status, string> = {
  idle: 'Standby',
  ready: 'Route ready',
  driving: 'Autonomous drive',
  paused: 'Paused',
  replanning: 'Replanning',
  arrived: 'Waypoint reached',
  blocked: 'No safe route',
  manual: 'Manual drive',
  low_power: 'Low power',
}

export const STATUS_TONE: Record<Status, string> = {
  idle: 'text-white/70',
  ready: 'text-route',
  driving: 'text-ok',
  paused: 'text-white',
  replanning: 'text-accent',
  arrived: 'text-ok',
  blocked: 'text-bad',
  manual: 'text-white',
  low_power: 'text-bad',
}

export const fmt = (v: number, d = 1, pad = 0) => {
  const s = Math.abs(v).toFixed(d).padStart(pad, '0')
  return (v < 0 ? '−' : '') + s
}

/** Compass bearing in degrees: 0 = north (−Z), 90 = east (+X). */
export const bearingDeg = (heading: number) => {
  const b = (Math.atan2(Math.sin(heading), -Math.cos(heading)) * 180) / Math.PI
  return (b + 360) % 360
}

export const clockText = (s: number) => {
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

/** Local mean solar time on the simulated sol, starting mid-afternoon. */
export const lmst = (s: number) => {
  const t = 14 * 3600 + 12 * 60 + s * 1.0275
  const h = Math.floor(t / 3600) % 24
  const m = Math.floor((t % 3600) / 60)
  const sec = Math.floor(t % 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}
