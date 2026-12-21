// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useUI, type Perception } from '../state/store'
import { ROVERCAM_ELEMENT_ID } from '../scene/Renderer'

const MODES: { id: Perception; label: string }[] = [
  { id: 'detect', label: 'Detect' },
  { id: 'segment', label: 'Segment' },
  { id: 'depth', label: 'Depth' },
]

const LEGEND: Record<Perception, { c: string; t: string }[]> = {
  detect: [
    { c: '#3ee6ff', t: 'Rock' },
    { c: '#ff6a2b', t: 'On route' },
  ],
  segment: [
    { c: '#1fc78c', t: 'Traversable' },
    { c: '#fab82e', t: 'Caution slope' },
    { c: '#f2383a', t: 'Hazard slope' },
    { c: '#c74cf2', t: 'Rock clearance' },
    { c: '#f6f1ea', t: 'Rock' },
  ],
  depth: [
    { c: '#fff7ea', t: '0 m' },
    { c: '#ff7a29', t: '15 m' },
    { c: '#6b0f14', t: '36 m' },
    { c: '#050505', t: '60 m+' },
  ],
}

export const RoverCamPanel = ({ className = '' }: { className?: string }) => {
  const perception = useUI((s) => s.perception)
  const detections = useUI((s) => s.detections)
  const alert = useUI((s) => s.snap.alert)
  const set = useUI((s) => s.set)

  return (
    <div className={className}>
      <div className="panel flex items-center justify-between border-b-0 px-3 pb-2 pt-2.5">
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-bad blink" />
          <span className="label text-white/70">Rover Cam · Navcam</span>
        </div>
        <div className="seg">
          {MODES.map((m) => (
            <button key={m.id} className="btn !h-6 !px-2 !text-[9.5px]" aria-pressed={perception === m.id} onClick={() => set({ perception: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* The WebGL renderer composites the navcam into this exact rectangle. */}
      <div id={ROVERCAM_ELEMENT_ID} className="relative aspect-[16/10] w-full overflow-hidden border border-white/15">
        {perception === 'detect' && (
          <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            {detections.map((d) => {
              const c = d.onRoute ? '#ff6a2b' : '#3ee6ff'
              return (
                <g key={d.id}>
                  <rect x={d.x} y={d.y} width={d.w} height={d.h} fill="none" stroke={c} strokeWidth={0.35} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 1.25 }} />
                </g>
              )
            })}
          </svg>
        )}
        {perception === 'detect' &&
          detections.map((d) => (
            <div
              key={d.id}
              className="num pointer-events-none absolute whitespace-nowrap px-1 text-[8.5px] leading-[13px]"
              style={{
                left: `${d.x}%`,
                top: `calc(${d.y}% - 13px)`,
                background: d.onRoute ? '#ff6a2b' : '#3ee6ff',
                color: '#050505',
              }}
            >
              {d.user ? 'ROCK*' : 'ROCK'}-{d.id} {d.dist.toFixed(1)}m
            </div>
          ))}
        {/* reticle */}
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2">
          <div className="absolute left-0 top-1/2 h-px w-1.5 bg-white/70" />
          <div className="absolute right-0 top-1/2 h-px w-1.5 bg-white/70" />
          <div className="absolute left-1/2 top-0 h-1.5 w-px bg-white/70" />
          <div className="absolute bottom-0 left-1/2 h-1.5 w-px bg-white/70" />
        </div>
        <div className="num pointer-events-none absolute left-2 top-1.5 text-[8.5px] tracking-wider text-white/75">
          SIMULATED · SCENE GEOMETRY · NO ML INFERENCE
        </div>
        {alert && alert.dist < 9 && (
          <div className="num pointer-events-none absolute bottom-1.5 right-2 bg-accent px-1.5 text-[9px] text-black">
            HAZARD {alert.dist.toFixed(1)} m
          </div>
        )}
      </div>

      <div className="panel flex flex-wrap items-center gap-x-3 gap-y-1 border-t-0 px-3 py-2">
        {LEGEND[perception].map((l) => (
          <span key={l.t} className="flex items-center gap-1.5 text-[10px] text-white/60">
            <span className="h-2 w-2" style={{ background: l.c }} />
            {l.t}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-white/35">
          {perception === 'detect' && `${detections.length} boxes`}
          {perception === 'segment' && 'from A* cost map'}
          {perception === 'depth' && 'linear depth'}
        </span>
      </div>
    </div>
  )
}
