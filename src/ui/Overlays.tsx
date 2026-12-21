// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useRef, useState } from 'react'
import { sim, syncStore, useUI } from '../state/store'
import { REHEARSE_LENGTH, rehearsal } from '../state/rehearse'
import { actions } from '../state/actions'
import { APP_NAME, AUTHOR, AUTHOR_URL } from '../sim/config'
import { STATUS_TEXT, STATUS_TONE, clockText, lmst } from './format'

const LEVEL_TONE = { info: 'text-white/60', ok: 'text-ok', warn: 'text-accent', alert: 'text-bad' } as const

export const EventLog = ({ className = '', lines = 6 }: { className?: string; lines?: number }) => {
  const log = useUI((s) => s.log)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [log])
  return (
    <div className={`panel px-3 py-2.5 ${className}`}>
      <div className="mb-1.5 label text-white/70">Mission log</div>
      <div className="overflow-y-auto pr-1" style={{ maxHeight: lines * 19 }}>
        {log.map((e) => (
          <div key={e.id} className="rise flex gap-2 text-[11px] leading-[19px]">
            <span className="num shrink-0 text-white/30">{clockText(e.t)}</span>
            <span className={LEVEL_TONE[e.level]}>{e.text}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
    </div>
  )
}

export const TopBar = ({ right }: { right?: React.ReactNode }) => {
  const s = useUI((st) => st.snap)
  const [first, second] = APP_NAME.split(' ', 2)
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="pointer-events-auto">
        <div className="flex items-baseline gap-2">
          <span className="text-[15px] font-semibold tracking-[0.32em]">{first}</span>
          <span className="text-[15px] font-light tracking-[0.32em] text-white/55">{APP_NAME.slice(first.length + 1) || second}</span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]">
          <span className={`flex items-center gap-1.5 font-medium uppercase tracking-[0.14em] ${STATUS_TONE[s.status]}`}>
            <span className={`h-1.5 w-1.5 rounded-full bg-current ${s.status === 'driving' || s.status === 'replanning' ? 'blink' : ''}`} />
            {STATUS_TEXT[s.status]}
          </span>
          <span className="num text-white/40">SOL 0418 · LMST {lmst(s.missionTime)}</span>
          <span className="num hidden text-white/40 sm:inline">SITE {s.seed}</span>
        </div>
        <Credit />
      </div>
      {right}
    </div>
  )
}

/** Author credit, always visible. */
export const Credit = ({ className = '' }: { className?: string }) => (
  <a
    href={AUTHOR_URL}
    target="_blank"
    rel="noopener"
    className={`pointer-events-auto mt-1.5 inline-flex items-center gap-1.5 text-[10.5px] tracking-wide text-white/55 transition-colors hover:text-accent ${className}`}
  >
    Built by <span className="font-medium text-white/85">{AUTHOR}</span>
    <span className="num text-white/40">· {AUTHOR_URL.replace('https://', '')} ↗</span>
  </a>
)

export const SiteButton = () => (
  <button className="btn pointer-events-auto !h-7 !px-2.5 !text-[10px]" onClick={() => actions.newSite()} disabled={useUI((s) => s.rehearse.phase !== 'off')} title="Generate a new procedural site">
    New site
  </button>
)

export const Hint = () => {
  const s = useUI((st) => st.snap)
  const tool = useUI((st) => st.tool)
  const rehearsing = useUI((st) => st.rehearse.phase !== 'off')
  if (rehearsing) return null
  let text = ''
  if (s.mode === 'manual') text = 'Drive with W A S D / arrow keys or the pad · Switch to Auto to plan routes'
  else if (!s.waypoint) text = tool === 'rock' ? 'Click the terrain to drop a rock' : 'Click the terrain or map to set a waypoint'
  else if (s.status === 'ready') text = 'Press Start (Space) to drive · Choose Rock to drop obstacles on the route'
  else if (s.status === 'driving') text = 'Choose Rock and click the cyan route to force a live replan'
  else if (s.status === 'blocked') text = 'No safe route: pick another waypoint or clear placed rocks'
  if (!text) return null
  return <div className="panel rise pointer-events-none px-3 py-1.5 text-[11px] text-white/70">{text}</div>
}

export const Toast = () => {
  const toast = useUI((s) => s.toast)
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!toast) return
    setShow(true)
    const t = setTimeout(() => setShow(false), 2600)
    return () => clearTimeout(t)
  }, [toast])
  if (!toast || !show) return null
  const tone = toast.level === 'alert' ? 'border-bad/60' : toast.level === 'warn' ? 'border-accent/60' : 'border-white/20'
  return (
    <div key={toast.id} className={`panel rise pointer-events-none border ${tone} px-3.5 py-2 text-[12px]`}>
      {toast.text}
    </div>
  )
}

export const RehearseOverlay = () => {
  const r = useUI((s) => s.rehearse)
  if (r.phase === 'off') return null
  if (r.phase === 'countdown') {
    return (
      <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-black/25">
        <div key={r.countdown} className="rise text-center">
          <div className="num text-[120px] font-light leading-none text-white">{r.countdown}</div>
          <div className="label mt-2 text-white/70">Rehearsal · press Esc to cancel</div>
        </div>
      </div>
    )
  }
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[86px] z-30 flex justify-center px-4 md:bottom-24">
      <div className="panel w-full max-w-[560px] px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div key={r.caption} className="rise text-[14px] font-medium tracking-wide">
            {r.caption}
          </div>
          <button className="btn pointer-events-auto !h-7 shrink-0 !text-[10px]" onClick={() => rehearsal.stop()}>
            Stop · Esc
          </button>
        </div>
        <div className="mt-2.5 flex items-center gap-3">
          <div className="h-[2px] flex-1 bg-white/10">
            <div className="h-full bg-accent" style={{ width: `${(r.t / REHEARSE_LENGTH) * 100}%` }} />
          </div>
          <span className="num text-[10px] text-white/50">
            {clockText(r.t)} / {clockText(REHEARSE_LENGTH)}
          </span>
        </div>
      </div>
    </div>
  )
}

/** Touch / mouse drive pad for manual mode. Multiple buttons can be held. */
export const DPad = () => {
  const mode = useUI((s) => s.snap.mode)
  const held = useRef(new Set<string>())
  if (mode !== 'manual') return null
  const apply = () => {
    const h = held.current
    sim.input.throttle = (h.has('up') ? 1 : 0) - (h.has('down') ? 1 : 0)
    sim.input.steer = (h.has('left') ? 1 : 0) - (h.has('right') ? 1 : 0)
  }
  const btn = (id: string, label: string, cls: string) => (
    <button
      className={`btn absolute !h-12 !w-12 justify-center !p-0 text-base ${cls}`}
      aria-label={id}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        held.current.add(id)
        apply()
      }}
      onPointerUp={() => {
        held.current.delete(id)
        apply()
      }}
      onPointerCancel={() => {
        held.current.delete(id)
        apply()
      }}
    >
      {label}
    </button>
  )
  return (
    <div className="panel pointer-events-auto relative h-[156px] w-[156px] rounded-full !bg-black/40 select-none touch-none">
      {btn('up', '▲', 'left-1/2 top-1.5 -translate-x-1/2')}
      {btn('down', '▼', 'bottom-1.5 left-1/2 -translate-x-1/2')}
      {btn('left', '◀', 'left-1.5 top-1/2 -translate-y-1/2')}
      {btn('right', '▶', 'right-1.5 top-1/2 -translate-y-1/2')}
      <div className="label absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">drive</div>
    </div>
  )
}

/** Keyboard: WASD/arrows drive, Space start/pause, 1–4 cameras, R/W tools, C compare, Esc stops rehearsal. */
export const useKeyboard = () => {
  useEffect(() => {
    const keys = new Set<string>()
    const apply = () => {
      sim.input.throttle = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0)
      sim.input.steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0)
    }
    const drive = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'])
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const k = e.key.toLowerCase()
      const ui = useUI.getState()
      if (k === 'escape') {
        rehearsal.stop()
        return
      }
      if (drive.has(k)) {
        if (ui.rehearse.phase !== 'off') return
        if (sim.mode !== 'manual') {
          if (sim.status === 'driving' || sim.status === 'replanning') return
          // Only arrows auto-switch: W is also the waypoint tool shortcut in auto mode.
          if (k.startsWith('arrow')) {
            sim.setMode('manual')
            syncStore()
          } else if (k === 'w') {
            ui.set({ tool: 'waypoint' })
            return
          } else return
        }
        e.preventDefault()
        keys.add(k)
        apply()
        return
      }
      if (e.repeat) return
      if (k === ' ') {
        e.preventDefault()
        if (ui.rehearse.phase === 'off') actions.startOrPause()
      } else if (k === '1') ui.set({ camera: 'orbit' })
      else if (k === '2') ui.set({ camera: 'chase' })
      else if (k === '3') ui.set({ camera: 'cinematic' })
      else if (k === '4') ui.set({ camera: 'top' })
      else if (k === 'r') ui.set({ tool: ui.tool === 'rock' ? 'waypoint' : 'rock' })
      else if (k === 'c') ui.set({ compare: !ui.compare })
      else if (k === 'v') ui.set({ perception: ui.perception === 'detect' ? 'segment' : ui.perception === 'segment' ? 'depth' : 'detect' })
    }
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase())
      apply()
    }
    const blur = () => {
      keys.clear()
      apply()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
}
