// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ROVER, SITE_SIZE } from '../sim/config'
import type { Terrain } from '../sim/terrain'
import type { Vec2 } from '../sim/planner'
import { sim, useUI } from '../state/store'
import { actions } from '../state/actions'
import { fmt } from './format'

const HALF = SITE_SIZE / 2
const BASE = 360

/** Hillshaded height map with hazard slopes tinted red. Map up = north (−Z). */
const renderBase = (t: Terrain) => {
  const c = document.createElement('canvas')
  c.width = c.height = BASE
  const g = c.getContext('2d')!
  const img = g.createImageData(BASE, BASE)
  const heights = new Float32Array(BASE * BASE)
  let lo = Infinity
  let hi = -Infinity
  for (let j = 0; j < BASE; j++)
    for (let i = 0; i < BASE; i++) {
      const h = t.height(-HALF + ((i + 0.5) / BASE) * SITE_SIZE, -HALF + ((j + 0.5) / BASE) * SITE_SIZE)
      heights[j * BASE + i] = h
      lo = Math.min(lo, h)
      hi = Math.max(hi, h)
    }
  const L = [-0.6, 0.55, -0.6]
  const ll = Math.hypot(...L)
  for (let j = 0; j < BASE; j++)
    for (let i = 0; i < BASE; i++) {
      const k = j * BASE + i
      const x = -HALF + ((i + 0.5) / BASE) * SITE_SIZE
      const z = -HALF + ((j + 0.5) / BASE) * SITE_SIZE
      const [nx, ny, nz] = t.normal(x, z)
      const shade = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ll)
      const e = (heights[k] - lo) / Math.max(1, hi - lo)
      let r = 70 + e * 70
      let gg = 38 + e * 40
      let b = 26 + e * 28
      const s = 0.35 + shade * 0.95
      r *= s
      gg *= s
      b *= s
      const slope = t.slopeDeg(x, z)
      if (slope > ROVER.maxSlopeDeg) {
        r = r * 0.6 + 190 * 0.4
        gg = gg * 0.6 + 45 * 0.4
        b = b * 0.6 + 45 * 0.4
      } else if (slope > ROVER.cautionSlopeDeg) {
        r = r * 0.8 + 180 * 0.2
        gg = gg * 0.8 + 120 * 0.2
        b *= 0.8
      }
      // Contour lines every 2 m.
      if (Math.abs(((heights[k] % 2) + 2) % 2) < 0.12) {
        r *= 1.18
        gg *= 1.18
        b *= 1.18
      }
      img.data.set([r, gg, b, 255], k * 4)
    }
  g.putImageData(img, 0, 0)
  return c
}

export const MiniMap = ({ className = '' }: { className?: string }) => {
  const seed = useUI((s) => s.snap.seed)
  const tool = useUI((s) => s.tool)
  const compare = useUI((s) => s.compare)
  const canvas = useRef<HTMLCanvasElement>(null)
  const base = useMemo(() => renderBase(sim.terrain), [seed]) // eslint-disable-line react-hooks/exhaustive-deps
  const [hover, setHover] = useState<{ x: number; z: number; slope: number } | null>(null)

  useEffect(() => {
    let raf = 0
    let last = 0
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      if (now - last < 66) return
      last = now
      const cv = canvas.current
      if (!cv) return
      const size = cv.clientWidth
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (cv.width !== Math.round(size * dpr)) {
        cv.width = cv.height = Math.round(size * dpr)
      }
      const g = cv.getContext('2d')!
      const S = cv.width
      const toPx = (p: Vec2) => [((p.x + HALF) / SITE_SIZE) * S, ((p.z + HALF) / SITE_SIZE) * S] as const
      const m = S / SITE_SIZE
      g.drawImage(base, 0, 0, S, S)

      // grid
      g.strokeStyle = 'rgba(255,255,255,0.06)'
      g.lineWidth = 1
      for (let i = 1; i < 8; i++) {
        const p = (i / 8) * S
        g.beginPath()
        g.moveTo(p, 0)
        g.lineTo(p, S)
        g.moveTo(0, p)
        g.lineTo(S, p)
        g.stroke()
      }

      // driven trace
      const tr = sim.trace
      if (tr.length > 1) {
        g.strokeStyle = 'rgba(255,106,43,0.75)'
        g.lineWidth = 1.5 * dpr
        g.beginPath()
        tr.forEach((p, i) => {
          const [x, y] = toPx(p)
          if (i) g.lineTo(x, y)
          else g.moveTo(x, y)
        })
        g.stroke()
      }

      const line = (pts: Vec2[], color: string, w: number, dash: number[] = []) => {
        if (pts.length < 2) return
        g.setLineDash(dash)
        g.strokeStyle = color
        g.lineWidth = w
        g.beginPath()
        pts.forEach((p, i) => {
          const [x, y] = toPx(p)
          if (i) g.lineTo(x, y)
          else g.moveTo(x, y)
        })
        g.stroke()
        g.setLineDash([])
      }
      if (compare && sim.alt?.ok) line(sim.alt.path, 'rgba(255,255,255,0.85)', 1.4 * dpr, [4 * dpr, 4 * dpr])
      const rem = sim.remainingPath()
      line(rem, 'rgba(62,230,255,0.25)', 6 * dpr)
      line(rem, '#3ee6ff', 2 * dpr)

      // rocks
      for (const k of sim.rocks) {
        const [x, y] = toPx(k)
        g.fillStyle = k.user ? '#ff6a2b' : 'rgba(245,240,232,0.85)'
        g.beginPath()
        g.arc(x, y, Math.max(1.2 * dpr, k.r * m), 0, Math.PI * 2)
        g.fill()
        if (k.user) {
          g.strokeStyle = 'rgba(255,106,43,0.6)'
          g.lineWidth = dpr
          g.beginPath()
          g.arc(x, y, (k.r + ROVER.halfWidth) * m, 0, Math.PI * 2)
          g.stroke()
        }
      }

      // waypoint
      const w = sim.waypoint
      if (w) {
        const [x, y] = toPx(w)
        const blocked = sim.plan && !sim.plan.ok
        g.strokeStyle = blocked ? '#ff3b4a' : sim.status === 'arrived' ? '#4dffb0' : '#ff6a2b'
        g.lineWidth = 1.5 * dpr
        g.beginPath()
        g.arc(x, y, 5 * dpr, 0, Math.PI * 2)
        g.moveTo(x - 9 * dpr, y)
        g.lineTo(x + 9 * dpr, y)
        g.moveTo(x, y - 9 * dpr)
        g.lineTo(x, y + 9 * dpr)
        g.stroke()
      }

      // rover with sensor cone
      const r = sim.rover
      const [rx, ry] = toPx(r)
      const ang = Math.atan2(Math.cos(r.heading), Math.sin(r.heading))
      g.save()
      g.translate(rx, ry)
      g.rotate(ang)
      g.fillStyle = 'rgba(255,255,255,0.08)'
      g.beginPath()
      g.moveTo(0, 0)
      g.arc(0, 0, 14 * m, -0.66, 0.66)
      g.closePath()
      g.fill()
      g.fillStyle = '#fff'
      g.beginPath()
      g.moveTo(7 * dpr, 0)
      g.lineTo(-5 * dpr, 4.5 * dpr)
      g.lineTo(-2.5 * dpr, 0)
      g.lineTo(-5 * dpr, -4.5 * dpr)
      g.closePath()
      g.fill()
      g.restore()
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [base, compare])

  const toWorld = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const b = e.currentTarget.getBoundingClientRect()
    return {
      x: ((e.clientX - b.left) / b.width) * SITE_SIZE - HALF,
      z: ((e.clientY - b.top) / b.height) * SITE_SIZE - HALF,
    }
  }

  return (
    <div className={`panel ${className}`}>
      <div className="flex items-center justify-between px-3 pb-2 pt-2.5">
        <span className="label text-white/70">Terrain map · {SITE_SIZE} m</span>
        <span className="num text-[10px] text-white/45">
          {hover ? `E ${fmt(hover.x, 0)} N ${fmt(-hover.z, 0)} · ${hover.slope.toFixed(0)}°` : 'N ↑'}
        </span>
      </div>
      <canvas
        ref={canvas}
        className={`mx-auto block aspect-square w-full max-w-[var(--map-max,100%)] border-y border-white/10 ${tool === 'rock' ? 'cursor-cell' : 'cursor-crosshair'}`}
        onPointerMove={(e) => {
          const p = toWorld(e)
          setHover({ ...p, slope: sim.terrain.slopeDeg(p.x, p.z) })
        }}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => {
          const p = toWorld(e)
          actions.clickGround(p.x, p.z)
        }}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[10px] text-white/55">
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-3 bg-route" /> A* route
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-3 bg-accent" /> Driven
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 bg-[#c8281f]" /> Slope &gt; {ROVER.maxSlopeDeg}°
        </span>
        <span className="ml-auto text-white/35">click: {tool === 'rock' ? 'drop rock' : 'set waypoint'}</span>
      </div>
    </div>
  )
}
