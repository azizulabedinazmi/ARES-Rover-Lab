// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { ROCK_MARGIN, ROVER } from './config'
import { clamp } from './noise'
import {
  CostGrid,
  ENERGY,
  FAILURE_TEXT,
  distToSegment,
  planPath,
  type PlanResult,
  type PlannerMode,
  type Vec2,
} from './planner'
import { createRover, updatePose, type RoverState } from './rover'
import { createTerrain, inSite, type Rock, type Terrain } from './terrain'

export type DriveMode = 'auto' | 'manual'
export type Status = 'idle' | 'ready' | 'driving' | 'paused' | 'replanning' | 'arrived' | 'blocked' | 'manual' | 'low_power'
export type LogLevel = 'info' | 'ok' | 'warn' | 'alert'
export type LogEntry = { id: number; t: number; level: LogLevel; text: string }
export type TracePoint = {
  t: number
  x: number
  z: number
  y: number
  heading: number
  speed: number
  battery: number
  status: Status
}
export type ObstacleAlert = { id: number; dist: number; bearing: number } | null
export type ActionResult = { ok: boolean; message: string }

const TRACE_INTERVAL = 0.5
const REPLAN_HOLD = 0.9
const SOLAR_W = 140
const IDLE_W = 60
const SENSOR_RANGE = 14
const SENSOR_HALF_FOV = (38 * Math.PI) / 180

/**
 * Framework-free mission simulation. The render loop calls step(dt);
 * UI reads snapshots. Every rover motion comes from the controller below.
 */
export class Sim {
  seed: number
  terrain!: Terrain
  grid!: CostGrid
  rocks: Rock[] = []
  rover!: RoverState

  mode: DriveMode = 'auto'
  plannerMode: PlannerMode = 'slope'
  status: Status = 'idle'
  waypoint: Vec2 | null = null
  plan: PlanResult | null = null
  /** The other planner mode's route for the same start/goal, for comparison. */
  alt: PlanResult | null = null
  path: Vec2[] = []
  pathIdx = 0
  plannedLength = 0
  replans = 0
  lastBlockedRockId: number | null = null

  missionTime = 0
  clock = 0
  log: LogEntry[] = []
  trace: TracePoint[] = []
  alert: ObstacleAlert = null
  input = { throttle: 0, steer: 0 }

  /** Incremented on structural changes so renderers can rebuild lazily. */
  version = { rocks: 0, path: 0, terrain: 0, log: 0 }

  private logId = 0
  private nextRockId = 1000
  private traceTimer = 0
  private replanTimer = 0
  private alerted = new Set<number>()
  private lastPlanFrom: Vec2 | null = null

  constructor(seed = 4217) {
    this.seed = seed
    this.loadSite(seed)
  }

  // ───────────────────────────── setup ─────────────────────────────

  loadSite(seed: number) {
    this.seed = seed
    this.terrain = createTerrain(seed)
    this.rocks = this.terrain.rocks.map((r) => ({ ...r }))
    this.grid = new CostGrid(this.terrain, this.rocks)
    this.version.terrain++
    this.reset(true)
  }

  reset(silent = false) {
    this.rocks = this.rocks.filter((r) => !r.user)
    this.grid.setRocks(this.rocks)
    this.rover = createRover(this.terrain, ENERGY.capacityWh)
    this.status = this.mode === 'manual' ? 'manual' : 'idle'
    this.waypoint = null
    this.plan = null
    this.alt = null
    this.path = []
    this.pathIdx = 0
    this.plannedLength = 0
    this.replans = 0
    this.missionTime = 0
    this.trace = []
    this.alert = null
    this.alerted.clear()
    this.input = { throttle: 0, steer: 0 }
    this.log = []
    this.version.rocks++
    this.version.path++
    this.version.log++
    if (!silent) this.emit('info', 'Mission reset. Rover at landing site.')
    else this.emit('info', `Site ${this.seed} loaded. ${this.rocks.length} rocks catalogued.`)
  }

  // ─────────────────────────── commands ────────────────────────────

  setWaypoint(x: number, z: number): ActionResult {
    if (!inSite(x, z)) {
      this.emit('warn', FAILURE_TEXT.goal_outside)
      return { ok: false, message: FAILURE_TEXT.goal_outside }
    }
    this.waypoint = { x, z }
    const res = this.replan('waypoint')
    if (res.ok && this.mode === 'auto' && (this.status === 'idle' || this.status === 'arrived' || this.status === 'blocked')) {
      this.status = 'ready'
    }
    return res
  }

  start(): ActionResult {
    if (this.mode !== 'auto') return { ok: false, message: 'Switch to autonomous mode to run a mission.' }
    if (!this.waypoint) return this.note('warn', 'Select a waypoint first.')
    if (this.batteryPct() < 5) return this.note('alert', 'Battery too low to drive.')
    if (!this.plan?.ok) {
      const r = this.replan('start')
      if (!r.ok) return r
    }
    if (this.status === 'arrived') return this.note('info', 'Already at the waypoint. Pick a new one.')
    this.status = 'driving'
    this.emit('ok', `Autonomous drive engaged. ${this.remainingLength().toFixed(1)} m to waypoint.`)
    return { ok: true, message: 'Driving' }
  }

  pause(): ActionResult {
    if (this.status !== 'driving' && this.status !== 'replanning') return { ok: false, message: 'Not driving.' }
    this.status = 'paused'
    this.emit('info', 'Mission paused. Holding position.')
    return { ok: true, message: 'Paused' }
  }

  resume(): ActionResult {
    if (this.status !== 'paused') return { ok: false, message: 'Not paused.' }
    this.status = 'driving'
    this.emit('ok', 'Mission resumed.')
    return { ok: true, message: 'Resumed' }
  }

  setMode(mode: DriveMode) {
    if (mode === this.mode) return
    this.mode = mode
    this.input = { throttle: 0, steer: 0 }
    if (mode === 'manual') {
      this.status = 'manual'
      this.emit('info', 'Manual drive. Use WASD / arrow keys or the on-screen pad.')
    } else {
      this.status = this.waypoint ? 'ready' : 'idle'
      if (this.waypoint) this.replan('mode')
      this.emit('info', 'Autonomous mode. Planner standing by.')
    }
  }

  setPlannerMode(m: PlannerMode) {
    if (m === this.plannerMode) return
    this.plannerMode = m
    this.emit('info', m === 'slope' ? 'Planner: slope-weighted A*.' : 'Planner: distance-only A* (slope limit still enforced).')
    if (this.waypoint) this.replan('planner')
  }

  addRock(x: number, z: number, r = 1.1): ActionResult {
    if (!inSite(x, z, 2)) return this.note('warn', 'Rock must be inside the site.')
    const d = Math.hypot(x - this.rover.x, z - this.rover.z)
    if (d < r + ROVER.halfLength + 1.2) return this.note('warn', 'Too close to the rover. Place the rock further ahead.')
    const rock: Rock = { id: this.nextRockId++, x, z, r, h: r * 0.95, rot: Math.random() * Math.PI * 2, user: true }
    this.rocks.push(rock)
    this.grid.setRocks(this.rocks)
    this.version.rocks++
    const label = `ROCK-${rock.id}`

    if (this.waypoint && Math.hypot(this.waypoint.x - x, this.waypoint.z - z) < r + ROVER.halfWidth + ROCK_MARGIN) {
      this.emit('alert', `${label} covers the waypoint.`)
      this.replan('rock')
      return { ok: true, message: 'Rock placed on waypoint' }
    }
    if (this.path.length > 1 && this.rockOnRemainingPath(rock)) {
      this.emit('alert', `${label} placed on the active route. Replanning from current position.`)
      this.lastBlockedRockId = rock.id
      const wasDriving = this.status === 'driving' || this.status === 'replanning'
      const res = this.replan('rock')
      if (res.ok && wasDriving) {
        this.status = 'replanning'
        this.replanTimer = REPLAN_HOLD
      }
      return res
    }
    this.emit('info', `${label} placed. Route unaffected.`)
    if (this.waypoint) this.refreshAlt()
    return { ok: true, message: 'Rock placed' }
  }

  clearUserRocks() {
    const n = this.rocks.filter((r) => r.user).length
    if (!n) return
    this.rocks = this.rocks.filter((r) => !r.user)
    this.grid.setRocks(this.rocks)
    this.version.rocks++
    this.emit('info', `Cleared ${n} placed rock${n > 1 ? 's' : ''}.`)
    if (this.waypoint) this.replan('clear')
  }

  // ─────────────────────────── planning ────────────────────────────

  private replan(reason: string): ActionResult {
    if (!this.waypoint) return { ok: false, message: 'No waypoint' }
    const from = { x: this.rover.x, z: this.rover.z }
    const res = planPath(this.grid, from, this.waypoint, this.plannerMode)
    this.lastPlanFrom = from
    if (!res.ok) {
      this.plan = res
      this.alt = null
      this.path = []
      this.pathIdx = 0
      this.version.path++
      if (this.mode === 'auto') this.status = 'blocked'
      this.emit('alert', `Planning failed: ${FAILURE_TEXT[res.reason]}`)
      return { ok: false, message: FAILURE_TEXT[res.reason] }
    }
    this.plan = res
    this.path = res.path
    this.pathIdx = 0
    if (reason === 'rock') this.replans++
    if (reason === 'waypoint' || reason === 'start') {
      this.distanceAtPlan = this.rover.distance
      this.replans = 0
    }
    this.plannedLength = this.rover.distance - this.distanceAtPlan + res.length
    this.refreshAlt()
    this.version.path++
    const verb = reason === 'rock' ? 'Replanned' : 'Route planned'
    this.emit(
      reason === 'rock' ? 'ok' : 'info',
      `${verb}: ${res.length.toFixed(1)} m, max slope ${res.maxSlope.toFixed(1)}°, ${res.expanded} nodes in ${res.ms.toFixed(1)} ms.`,
    )
    return { ok: true, message: verb }
  }

  /** Distance travelled since the current mission plan was first made. */
  private distanceAtPlan = 0

  private refreshAlt() {
    if (!this.waypoint || !this.lastPlanFrom) return
    const other: PlannerMode = this.plannerMode === 'slope' ? 'distance' : 'slope'
    this.alt = planPath(this.grid, { x: this.rover.x, z: this.rover.z }, this.waypoint, other)
  }

  private rockOnRemainingPath(rock: Rock) {
    const pts = this.remainingPath()
    const clear = rock.r + ROVER.halfWidth + ROCK_MARGIN * 0.5
    for (let i = 1; i < pts.length; i++) {
      if (distToSegment(rock, pts[i - 1], pts[i]) < clear) return true
    }
    return false
  }

  /** Current position followed by the rest of the planned route. */
  remainingPath(): Vec2[] {
    if (this.path.length < 2) return []
    return [{ x: this.rover.x, z: this.rover.z }, ...this.path.slice(this.pathIdx + 1)]
  }

  remainingLength() {
    const p = this.remainingPath()
    let s = 0
    for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z)
    return s
  }

  progress() {
    if (this.status === 'arrived') return 1
    if (!this.waypoint || this.path.length < 2) return 0
    const travelled = this.rover.distance - this.distanceAtPlan
    const remaining = this.remainingLength()
    const total = travelled + remaining
    return total > 0 ? clamp(travelled / total, 0, 1) : 0
  }

  batteryPct() {
    return (this.rover.batteryWh / ENERGY.capacityWh) * 100
  }

  // ─────────────────────────── stepping ────────────────────────────

  step(dt: number) {
    dt = Math.min(dt, 0.05)
    this.clock += dt
    const r = this.rover
    const moving = this.status === 'driving' || this.status === 'manual'
    if (this.status === 'driving' || this.status === 'replanning' || (this.status === 'manual' && r.speed !== 0)) {
      this.missionTime += dt
    }

    if (this.status === 'replanning') {
      this.replanTimer -= dt
      r.speed *= Math.max(0, 1 - dt * 4)
      if (this.replanTimer <= 0) this.status = 'driving'
    }

    let targetSpeed = 0
    let yawCmd = 0

    if (this.status === 'driving') {
      const ctl = this.pursue()
      targetSpeed = ctl.speed
      yawCmd = ctl.yaw
    } else if (this.status === 'manual') {
      targetSpeed = this.input.throttle * ROVER.maxSpeed * 0.85
      yawCmd = this.input.steer * ROVER.maxYawRate
    }

    // Terrain response: grade along heading limits speed; slopes above the limit stop the rover.
    const fx = Math.sin(r.heading)
    const fz = Math.cos(r.heading)
    const dir = Math.sign(targetSpeed) || 1
    const ahead = 1.8 * dir
    const hNow = this.terrain.height(r.x, r.z)
    const hAhead = this.terrain.height(r.x + fx * ahead, r.z + fz * ahead)
    const grade = (hAhead - hNow) / Math.abs(ahead)
    const slopeAhead = this.terrain.slopeDeg(r.x + fx * ahead, r.z + fz * ahead)
    if (targetSpeed !== 0) {
      targetSpeed *= clamp(1 - Math.max(0, grade) * 1.6, 0.35, 1)
      if (slopeAhead > ROVER.maxSlopeDeg + 2 && grade > 0.2) {
        targetSpeed = 0
        if (this.status === 'manual') this.flash('warn', 'Slope limit: terrain ahead too steep.')
      }
    }

    // Hull vs rocks: never drive through an obstacle, even manually.
    if (targetSpeed !== 0) {
      const nx = r.x + fx * dir * (ROVER.halfLength + 0.4)
      const nz = r.z + fz * dir * (ROVER.halfLength + 0.4)
      for (const k of this.rocks) {
        if (Math.hypot(nx - k.x, nz - k.z) < k.r + ROVER.halfWidth * 0.8) {
          targetSpeed = 0
          this.flash('alert', `Contact avoided: ROCK-${k.id} directly ${dir > 0 ? 'ahead' : 'behind'}.`)
          break
        }
      }
      if (!inSite(r.x + fx * dir * 3, r.z + fz * dir * 3, 0)) targetSpeed = 0
    }

    // Battery
    if (r.batteryWh <= ENERGY.capacityWh * 0.03 && targetSpeed !== 0) {
      targetSpeed = 0
      if (this.status !== 'low_power') {
        this.status = 'low_power'
        this.emit('alert', 'Battery critical. Drive inhibited until panels recharge.')
      }
    }
    if (this.status === 'low_power' && r.batteryWh > ENERGY.capacityWh * 0.1) {
      this.status = this.mode === 'manual' ? 'manual' : this.waypoint ? 'ready' : 'idle'
      this.emit('ok', 'Battery recovered.')
    }

    // First-order actuator response.
    const accel = 1.4
    const dv = clamp(targetSpeed - r.speed, -accel * dt * 2, accel * dt)
    r.speed += dv
    if (Math.abs(r.speed) < 0.005 && targetSpeed === 0) r.speed = 0
    r.yawRate += (clamp(yawCmd, -ROVER.maxYawRate, ROVER.maxYawRate) - r.yawRate) * Math.min(1, dt * 6)
    r.heading += r.yawRate * dt
    const step = r.speed * dt
    r.x += fx * step
    r.z += fz * step
    r.distance += Math.abs(step)
    r.wheelSpin += step / ROVER.wheelRadius

    updatePose(r, this.terrain, Math.min(1, dt * 10))

    // Power: drive load scales with speed and climbing, panels add a steady trickle.
    const climbRate = Math.max(0, grade * r.speed)
    const driveW = Math.abs(r.speed) * ENERGY.whPerMetre * 3600 + climbRate * ENERGY.whPerMetreClimb * 3600 * 0.25
    const turnW = Math.abs(r.yawRate) * 220
    r.powerW = IDLE_W + driveW + turnW - SOLAR_W
    r.batteryWh = clamp(r.batteryWh - (r.powerW * dt) / 3600, 0, ENERGY.capacityWh)

    this.sense()

    this.traceTimer -= dt
    if (this.traceTimer <= 0 && (moving || r.speed !== 0)) {
      this.traceTimer = TRACE_INTERVAL
      this.trace.push({
        t: +this.missionTime.toFixed(2),
        x: +r.x.toFixed(2),
        z: +r.z.toFixed(2),
        y: +r.y.toFixed(2),
        heading: +((r.heading * 180) / Math.PI).toFixed(1),
        speed: +r.speed.toFixed(3),
        battery: +this.batteryPct().toFixed(2),
        status: this.status,
      })
      if (this.trace.length > 20000) this.trace.shift()
    }
  }

  /** Pure-pursuit path follower. Returns commanded speed and yaw rate. */
  private pursue() {
    const r = this.rover
    const P = this.path
    if (P.length < 2 || !this.waypoint) return { speed: 0, yaw: 0 }

    // Advance the active segment to the closest projection ahead of the rover.
    let best = this.pathIdx
    let bestD = Infinity
    for (let i = this.pathIdx; i < Math.min(P.length - 1, this.pathIdx + 4); i++) {
      const d = distToSegment(r, P[i], P[i + 1])
      if (d < bestD - 1e-6) {
        bestD = d
        best = i
      }
    }
    if (best !== this.pathIdx) {
      this.pathIdx = best
      this.version.path++
    }

    const goal = this.waypoint
    const toGoal = Math.hypot(goal.x - r.x, goal.z - r.z)
    if (toGoal < 0.9) {
      this.status = 'arrived'
      r.speed *= 0.3
      this.path = []
      this.version.path++
      this.emit(
        'ok',
        `Waypoint reached. ${(r.distance - this.distanceAtPlan).toFixed(1)} m driven, ${this.replans} replan${this.replans === 1 ? '' : 's'}, battery ${this.batteryPct().toFixed(1)}%.`,
      )
      return { speed: 0, yaw: 0 }
    }

    const look = 3.2 + Math.abs(r.speed) * 0.9
    const target = this.pointAhead(look)
    const fx = Math.sin(r.heading)
    const fz = Math.cos(r.heading)
    const dx = target.x - r.x
    const dz = target.z - r.z
    // Signed angle from heading to target (positive = turn toward +heading).
    const alpha = Math.atan2(fz * dx - fx * dz, fx * dx + fz * dz)
    const L = Math.max(0.5, Math.hypot(dx, dz))

    if (Math.abs(alpha) > 0.95) {
      // Point turn (skid steer) when badly misaligned.
      return { speed: 0, yaw: Math.sign(alpha) * ROVER.maxYawRate * 0.9 }
    }
    const kappa = (2 * Math.sin(alpha)) / L
    let speed = ROVER.maxSpeed
    speed *= clamp(1 - Math.abs(kappa) * 1.6, 0.3, 1)
    speed *= clamp(toGoal / 6, 0.25, 1)
    const yaw = clamp(speed * kappa, -ROVER.maxYawRate, ROVER.maxYawRate)
    return { speed, yaw }
  }

  /** Point at arc-length `dist` ahead along the remaining route. */
  private pointAhead(dist: number): Vec2 {
    const pts = this.remainingPath()
    let left = dist
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]
      const b = pts[i]
      const seg = Math.hypot(b.x - a.x, b.z - a.z)
      if (seg >= left) {
        const t = left / seg
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
      }
      left -= seg
    }
    return pts[pts.length - 1] ?? { x: this.rover.x, z: this.rover.z }
  }

  /** Simulated forward hazard camera: nearest rock inside range and FOV. */
  private sense() {
    const r = this.rover
    let best: ObstacleAlert = null
    for (const k of this.rocks) {
      const dx = k.x - r.x
      const dz = k.z - r.z
      const d = Math.hypot(dx, dz) - k.r
      if (d > SENSOR_RANGE) continue
      const bearing = Math.atan2(dx, dz) - r.heading
      const b = Math.atan2(Math.sin(bearing), Math.cos(bearing))
      if (Math.abs(b) > SENSOR_HALF_FOV) continue
      if (!best || d < best.dist) best = { id: k.id, dist: d, bearing: b }
    }
    this.alert = best
    if (best && !this.alerted.has(best.id) && best.dist < 9 && (this.status === 'driving' || this.status === 'manual')) {
      this.alerted.add(best.id)
      this.emit('warn', `Hazard cam: ROCK-${best.id} at ${best.dist.toFixed(1)} m, bearing ${((best.bearing * 180) / Math.PI).toFixed(0)}°.`)
    }
  }

  // ───────────────────────────── log ───────────────────────────────

  private lastFlash = ''
  private lastFlashAt = -10

  /** Rate-limited log entry for repeating conditions. */
  private flash(level: LogLevel, text: string) {
    if (text === this.lastFlash && this.clock - this.lastFlashAt < 4) return
    this.lastFlash = text
    this.lastFlashAt = this.clock
    this.emit(level, text)
  }

  private note(level: LogLevel, text: string): ActionResult {
    this.emit(level, text)
    return { ok: false, message: text }
  }

  emit(level: LogLevel, text: string) {
    this.log.push({ id: ++this.logId, t: this.missionTime, level, text })
    if (this.log.length > 200) this.log.shift()
    this.version.log++
  }

  // ─────────────────────────── export ──────────────────────────────

  traceCSV() {
    const head = 't_s,x_m,z_m,elev_m,heading_deg,speed_mps,battery_pct,status'
    const rows = this.trace.map((p) => [p.t, p.x, p.z, p.y, p.heading, p.speed, p.battery, p.status].join(','))
    return [head, ...rows].join('\n')
  }

  traceJSON() {
    return JSON.stringify(
      {
        site: this.seed,
        planner: this.plannerMode,
        waypoint: this.waypoint,
        replans: this.replans,
        distance_m: +this.rover.distance.toFixed(2),
        placedRocks: this.rocks.filter((r) => r.user).map(({ id, x, z, r }) => ({ id, x: +x.toFixed(2), z: +z.toFixed(2), r })),
        trace: this.trace,
      },
      null,
      2,
    )
  }
}
