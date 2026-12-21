// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useUI } from '../state/store'
import { bearingDeg, clockText, fmt } from './format'
import { ROVER } from '../sim/config'

const Row = ({ k, v, unit, tone }: { k: string; v: string; unit?: string; tone?: string }) => (
  <div className="flex items-baseline justify-between gap-3 py-[3px]">
    <span className="label">{k}</span>
    <span className={`num text-[12.5px] ${tone ?? 'text-white/90'}`}>
      {v}
      {unit && <span className="ml-1 text-[10px] text-white/40">{unit}</span>}
    </span>
  </div>
)

const Bar = ({ v, tone = 'bg-white' }: { v: number; tone?: string }) => (
  <div className="h-[3px] w-full bg-white/10">
    <div className={`h-full ${tone} transition-[width] duration-300`} style={{ width: `${Math.max(0, Math.min(100, v * 100))}%` }} />
  </div>
)

/** Attitude indicator: horizon line tilted by roll, shifted by pitch. */
const Attitude = ({ pitch, roll }: { pitch: number; roll: number }) => {
  const p = (pitch * 180) / Math.PI
  const r = (roll * 180) / Math.PI
  const warn = Math.abs(p) > ROVER.cautionSlopeDeg || Math.abs(r) > ROVER.cautionSlopeDeg
  return (
    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-white/15">
      <div className="absolute inset-0" style={{ transform: `rotate(${-r}deg) translateY(${p * 0.9}px)` }}>
        <div className="absolute left-[-50%] right-[-50%] top-1/2 bottom-[-100%] bg-accent/25" />
        <div className={`absolute left-[-50%] right-[-50%] top-1/2 h-px ${warn ? 'bg-accent' : 'bg-white/70'}`} />
      </div>
      <div className="absolute left-1/2 top-1/2 h-px w-6 -translate-x-1/2 bg-white" />
      <div className="absolute left-1/2 top-1/2 h-1.5 w-px -translate-x-1/2 bg-white" />
    </div>
  )
}

export const Telemetry = ({ compact = false }: { compact?: boolean }) => {
  const s = useUI((st) => st.snap)
  const battTone = s.battery < 15 ? 'bg-bad' : s.battery < 35 ? 'bg-accent' : 'bg-white'
  const eta = s.speed > 0.15 && s.status === 'driving' ? s.remaining / Math.max(0.3, s.speed) : null

  if (compact) {
    return (
      <div className="panel grid grid-cols-4 gap-x-3 px-3 py-2">
        {[
          ['Speed', fmt(Math.abs(s.speed), 2), 'm/s'],
          ['Dist', fmt(s.distance, 1), 'm'],
          ['Batt', fmt(s.battery, 0), '%'],
          ['Prog', fmt(s.progress * 100, 0), '%'],
        ].map(([k, v, u]) => (
          <div key={k}>
            <div className="label">{k}</div>
            <div className="num text-[12px]">
              {v}
              <span className="ml-0.5 text-[9px] text-white/40">{u}</span>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="panel w-[300px] px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label text-white/70">Telemetry</span>
        <span className="num text-[10px] text-white/40">T+{clockText(s.missionTime)}</span>
      </div>
      <Row k="Position" v={`E ${fmt(s.x, 1, 5)}  N ${fmt(-s.z, 1, 5)}`} unit="m" />
      <Row k="Elevation" v={fmt(s.y - ROVER.clearance - ROVER.wheelRadius, 2)} unit="m" />
      <Row k="Heading" v={fmt(bearingDeg(s.heading), 0, 3)} unit="°" />
      <Row k="Speed" v={fmt(Math.abs(s.speed), 2)} unit="m/s" />
      <Row k="Odometry" v={fmt(s.distance, 1)} unit="m" />

      <div className="my-2 flex items-center gap-3">
        <Attitude pitch={s.pitch} roll={s.roll} />
        <div className="flex-1">
          <Row k="Pitch" v={fmt((s.pitch * 180) / Math.PI, 1)} unit="°" />
          <Row k="Roll" v={fmt((s.roll * 180) / Math.PI, 1)} unit="°" />
        </div>
      </div>

      <div className="mt-1">
        <div className="flex items-baseline justify-between">
          <span className="label">Battery</span>
          <span className="num text-[12.5px]">
            {fmt(s.battery, 1)}
            <span className="ml-1 text-[10px] text-white/40">% · {s.powerW >= 0 ? '−' : '+'}{fmt(Math.abs(s.powerW), 0)} W</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar v={s.battery / 100} tone={battTone} />
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <span className="label">Mission progress</span>
          <span className="num text-[12.5px]">
            {fmt(s.progress * 100, 0)}
            <span className="ml-1 text-[10px] text-white/40">%</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar v={s.progress} tone="bg-route" />
        </div>
        <div className="mt-1.5 flex justify-between text-[10.5px] text-white/50">
          <span className="num">{s.waypoint && s.status !== 'arrived' ? `${fmt(s.remaining, 1)} m to go` : '—'}</span>
          <span className="num">{eta !== null ? `ETA ${clockText(eta)}` : s.replans ? `${s.replans} replan${s.replans > 1 ? 's' : ''}` : ''}</span>
        </div>
      </div>
    </div>
  )
}
