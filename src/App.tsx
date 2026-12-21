// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useState } from 'react'
import { Scene } from './scene/Scene'
import { RoverCamPanel } from './ui/RoverCamPanel'
import { MiniMap } from './ui/MiniMap'
import { Telemetry } from './ui/Telemetry'
import { CameraSwitch, ComparePanel, ControlDock } from './ui/Controls'
import { Credit, DPad, EventLog, Hint, RehearseOverlay, SiteButton, Toast, TopBar, useKeyboard } from './ui/Overlays'
import { sim, useUI } from './state/store'
import { actions } from './state/actions'
import { rehearsal } from './state/rehearse'

const useMedia = (q: string) => {
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const h = () => setM(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [q])
  return m
}

const hasWebGL2 = () => {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

const NoWebGL = () => (
  <div className="flex h-full items-center justify-center p-8 text-center">
    <div className="max-w-md">
      <div className="label mb-3 text-accent">WebGL 2 unavailable</div>
      <p className="text-sm leading-relaxed text-white/70">
        This lab renders the Martian surface with WebGL 2. Enable hardware acceleration in your browser settings, or open the page in a current version of Chrome, Edge, Firefox or Safari.
      </p>
      <Credit className="mt-6" />
    </div>
  </div>
)

type MobilePanel = 'cam' | 'map' | 'log' | null

const Desktop = () => (
  <div className="pointer-events-none absolute inset-0 flex flex-col p-4">
    <TopBar
      right={
        <div className="flex items-center gap-2">
          <CameraSwitch />
          <SiteButton />
        </div>
      }
    />
    <div className="relative mt-4 flex min-h-0 flex-1 justify-between gap-4">
      <div className="flex min-h-0 w-[300px] flex-col justify-between gap-3">
        <EventLog className="pointer-events-auto" lines={7} />
        <div className="flex flex-col gap-3">
          <ComparePanel />
          <div className="pointer-events-auto">
            <Telemetry />
          </div>
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
        <div className="absolute left-1/2 top-0 -translate-x-1/2">
          <Toast />
        </div>
        <div className="self-start pl-2">
          <DPad />
        </div>
        <Hint />
      </div>
      <div className="pointer-events-auto flex min-h-0 w-[330px] flex-col gap-3 overflow-y-auto [--map-max:max(180px,calc(100vh-575px))]">
        <RoverCamPanel />
        <MiniMap />
      </div>
    </div>
    <div className="mt-3 flex justify-center">
      <ControlDock />
    </div>
    <RehearseOverlay />
  </div>
)

const Mobile = () => {
  const [panel, setPanel] = useState<MobilePanel>(null)
  const tab = (id: Exclude<MobilePanel, null>, label: string) => (
    <button className="btn pointer-events-auto !h-7 !px-2.5 !text-[10px]" aria-pressed={panel === id} onClick={() => setPanel(panel === id ? null : id)}>
      {label}
    </button>
  )
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <TopBar right={<SiteButton />} />
      <div className="flex items-center justify-between gap-2">
        <CameraSwitch />
        <div className="seg">
          {tab('cam', 'Cam')}
          {tab('map', 'Map')}
          {tab('log', 'Log')}
        </div>
      </div>
      <Telemetry compact />
      <div className="flex justify-center">
        <Toast />
      </div>
      <div className="min-h-0 flex-1" />
      <div className="pointer-events-auto">
        {panel === 'cam' && <RoverCamPanel className="rise" />}
        {panel === 'map' && <MiniMap className="rise mx-auto max-w-[360px]" />}
        {panel === 'log' && <EventLog className="rise" lines={6} />}
      </div>
      <div className="flex items-end justify-between gap-2">
        <ComparePanel />
        <DPad />
      </div>
      <div className="flex justify-center">
        <Hint />
      </div>
      <ControlDock />
      <RehearseOverlay />
    </div>
  )
}

export const App = () => {
  const desktop = useMedia('(min-width: 1024px)')
  const [gl2] = useState(hasWebGL2)
  useKeyboard()

  useEffect(() => {
    if (import.meta.env.DEV) {
      ;(window as unknown as Record<string, unknown>).__sim = { sim, actions, ui: useUI, rehearsal }
    }
  }, [])

  if (!gl2) return <NoWebGL />
  return (
    <div className="relative h-full w-full select-none">
      <div className="absolute inset-0">
        <Scene />
      </div>
      {/* Thin frame + vignette keeps the 3D view the hero without dashboard clutter. */}
      <div className="pointer-events-none absolute inset-0 shadow-[inset_0_0_160px_rgba(0,0,0,0.55)]" />
      {desktop ? <Desktop /> : <Mobile />}
    </div>
  )
}
