// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useRef, useState } from 'react'
import { sim, syncStore, useUI, type CameraMode } from '../state/store'
import { actions } from '../state/actions'
import { rehearsal } from '../state/rehearse'
import { fmt } from './format'

const Icon = ({ d, className = '' }: { d: string; className?: string }) => (
  <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${className}`} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)

const I = {
  play: 'M4.5 3v10l8-5z',
  pause: 'M5 3v10M11 3v10',
  reset: 'M3 8a5 5 0 1 0 1.6-3.7M3 3v3h3',
  target: 'M8 2v3M8 11v3M2 8h3M11 8h3M8 8h.01',
  rock: 'M3 11l2-5 4-2 4 3 0 4-3 2H5z',
  film: 'M2.5 3.5h11v9h-11zM5 3.5v9M11 3.5v9',
  down: 'M8 3v8M4.5 7.5 8 11l3.5-3.5M3 13h10',
  x: 'M4 4l8 8M12 4l-8 8',
}

export const ControlDock = () => {
  const s = useUI((st) => st.snap)
  const tool = useUI((st) => st.tool)
  const compare = useUI((st) => st.compare)
  const rehearsing = useUI((st) => st.rehearse.phase !== 'off')
  const set = useUI((st) => st.set)
  const [exportOpen, setExportOpen] = useState(false)

  const driving = s.status === 'driving' || s.status === 'replanning'
  const primaryLabel = driving ? 'Pause' : s.status === 'paused' ? 'Resume' : 'Start'
  const canStart = s.mode === 'auto' && (driving || s.status === 'paused' || (!!s.waypoint && s.plan?.ok && s.status !== 'arrived'))

  return (
    <div className="panel pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto px-2 py-2 lg:flex-wrap lg:justify-center lg:overflow-visible">
      <button className={`btn ${driving ? '' : 'primary'}`} onClick={actions.startOrPause} disabled={!canStart || rehearsing} title="Space">
        <Icon d={driving ? I.pause : I.play} />
        {primaryLabel}
      </button>
      <button className="btn" onClick={actions.reset} disabled={rehearsing} title="Reset mission">
        <Icon d={I.reset} />
        Reset
      </button>

      <span className="mx-1 h-5 w-px shrink-0 bg-white/12" />

      <div className="seg" role="group" aria-label="Drive mode">
        {(['auto', 'manual'] as const).map((m) => (
          <button
            key={m}
            className="btn"
            aria-pressed={s.mode === m}
            disabled={rehearsing}
            onClick={() => {
              sim.setMode(m)
              syncStore()
            }}
          >
            {m === 'auto' ? 'Auto' : 'Manual'}
          </button>
        ))}
      </div>

      <span className="mx-1 h-5 w-px shrink-0 bg-white/12" />

      <div className="seg" role="group" aria-label="Click tool">
        <button className="btn" aria-pressed={tool === 'waypoint'} onClick={() => set({ tool: 'waypoint' })} title="W · set waypoint">
          <Icon d={I.target} />
          Waypoint
        </button>
        <button className="btn" aria-pressed={tool === 'rock'} onClick={() => set({ tool: 'rock' })} title="R · drop rock">
          <Icon d={I.rock} />
          Rock
        </button>
      </div>
      <button className="btn" disabled={!s.userRocks || rehearsing} onClick={() => (sim.clearUserRocks(), syncStore())} title="Remove placed rocks">
        Clear {s.userRocks ? `(${s.userRocks})` : ''}
      </button>
      {tool === 'rock' && s.plan?.ok && s.mode === 'auto' && (
        <button
          className="btn"
          onClick={() => {
            const p = actions.pointOnRoute(14) ?? actions.pointOnRoute(8)
            if (p) actions.addRock(p.x, p.z, 1.3)
          }}
          title="Drop a rock 14 m ahead on the active route"
        >
          On route
        </button>
      )}

      <span className="mx-1 h-5 w-px shrink-0 bg-white/12" />

      <div className="seg" role="group" aria-label="Planner cost">
        {(['slope', 'distance'] as const).map((m) => (
          <button
            key={m}
            className="btn"
            aria-pressed={s.planner === m}
            disabled={rehearsing}
            onClick={() => {
              sim.setPlannerMode(m)
              syncStore()
            }}
          >
            {m === 'slope' ? 'Slope A*' : 'Distance A*'}
          </button>
        ))}
      </div>
      <button className="btn" aria-pressed={compare} onClick={() => set({ compare: !compare })}>
        Compare
      </button>

      <span className="mx-1 h-5 w-px shrink-0 bg-white/12" />

      {rehearsing ? (
        <button className="btn" onClick={() => rehearsal.stop()}>
          <Icon d={I.x} />
          Stop rehearsal
        </button>
      ) : (
        <button className="btn" onClick={() => rehearsal.start()} title="72-second scripted walkthrough">
          <Icon d={I.film} />
          Rehearse
        </button>
      )}

      <div className="relative">
        <button className="btn" onClick={() => setExportOpen((v) => !v)} disabled={!s.traceLen}>
          <Icon d={I.down} />
          Trace
        </button>
        {exportOpen && (
          <ExportMenu onClose={() => setExportOpen(false)} />
        )}
      </div>
    </div>
  )
}

const ExportMenu = ({ onClose }: { onClose: () => void }) => {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose()
    window.addEventListener('pointerdown', h)
    return () => window.removeEventListener('pointerdown', h)
  }, [onClose])
  const n = useUI((s) => s.snap.traceLen)
  return (
    <div ref={ref} className="panel rise fixed bottom-16 right-4 z-50 w-48 p-1 md:absolute md:bottom-10 md:right-0">
      <div className="label px-2 py-1.5">{n} samples · 2 Hz</div>
      {(['csv', 'json'] as const).map((k) => (
        <button
          key={k}
          className="block w-full px-2 py-1.5 text-left text-[12px] text-white/85 hover:bg-white/10"
          onClick={() => {
            actions.download(k)
            onClose()
          }}
        >
          Download {k.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

const CAMS: { id: CameraMode; label: string; key: string }[] = [
  { id: 'orbit', label: 'Orbit', key: '1' },
  { id: 'chase', label: 'Chase', key: '2' },
  { id: 'cinematic', label: 'Cinema', key: '3' },
  { id: 'top', label: 'Top', key: '4' },
]

export const CameraSwitch = () => {
  const camera = useUI((s) => s.camera)
  const set = useUI((s) => s.set)
  return (
    <div className="seg pointer-events-auto" role="group" aria-label="Camera">
      {CAMS.map((c) => (
        <button key={c.id} className="btn !h-7 !px-2.5 !text-[10px]" aria-pressed={camera === c.id} onClick={() => set({ camera: c.id })} title={`Key ${c.key}`}>
          {c.label}
        </button>
      ))}
    </div>
  )
}

/** Side-by-side numbers for slope-weighted vs distance-only routes. */
export const ComparePanel = () => {
  const s = useUI((st) => st.snap)
  const compare = useUI((st) => st.compare)
  if (!compare) return null
  const slope = s.planner === 'slope' ? s.plan : s.alt
  const dist = s.planner === 'distance' ? s.plan : s.alt
  const rows: [string, (r: NonNullable<typeof slope>) => string, string][] = [
    ['Length', (r) => fmt(r.length, 1), 'm'],
    ['Climb', (r) => fmt(r.climb, 1), 'm'],
    ['Max slope', (r) => fmt(r.maxSlope, 1), '°'],
    ['Energy', (r) => fmt(r.energyWh, 0), 'Wh'],
    ['Nodes', (r) => String(r.expanded), ''],
  ]
  const cell = (r: typeof slope, f: (r: NonNullable<typeof slope>) => string) => (r ? (r.ok ? f(r) : 'blocked') : '—')
  return (
    <div className="panel rise pointer-events-auto w-[280px] px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label text-white/70">Route comparison</span>
        <span className="text-[10px] text-white/40">from rover</span>
      </div>
      {!s.waypoint ? (
        <p className="text-[11.5px] leading-relaxed text-white/55">Set a waypoint to compare a slope-weighted A* route against a distance-only one.</p>
      ) : (
        <table className="w-full text-[11.5px]">
          <thead>
            <tr className="label">
              <th className="pb-1 text-left font-medium" />
              <th className="pb-1 text-right font-medium text-route">Slope A*</th>
              <th className="pb-1 text-right font-medium text-white/80">Distance A*</th>
            </tr>
          </thead>
          <tbody className="num">
            {rows.map(([k, f, u]) => (
              <tr key={k} className="border-t border-white/[0.06]">
                <td className="py-1 font-sans text-white/50">{k}</td>
                <td className="py-1 text-right">
                  {cell(slope, f)} <span className="text-[9px] text-white/35">{u}</span>
                </td>
                <td className="py-1 text-right">
                  {cell(dist, f)} <span className="text-[9px] text-white/35">{u}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-2 text-[10px] leading-snug text-white/40">Dashed white line = the planner not in use. Both respect the {24}° hard slope limit and rock clearance.</p>
    </div>
  )
}
