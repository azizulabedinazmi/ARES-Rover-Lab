// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { ROCK_MARGIN, ROVER } from '../sim/config'
import { distToSegment } from '../sim/planner'
import { sim, useUI, type Detection } from '../state/store'
import { depthMaterial, fillClassTexture, flatMaterial, makeClassTexture, postMaterial, segTerrainMaterial, type PerceptionTag } from './materials'
import { navcamPose } from './Rover'

export const ROVERCAM_ELEMENT_ID = 'rovercam-view'
const DETECT_RANGE = 48
const NAVCAM_FOV = 60

type Saved = { obj: THREE.Object3D; material?: THREE.Material | THREE.Material[]; visible: boolean }

/**
 * Takes over rendering (priority 1): draws the main view, then renders the rover's
 * navcam into an offscreen target with per-mode material overrides and composites
 * it into the screen rectangle under the Rover Cam panel.
 */
export const Renderer = () => {
  const { gl, scene, camera } = useThree()
  const navcam = useMemo(() => new THREE.PerspectiveCamera(NAVCAM_FOV, 1.6, 0.1, 240), [])
  const target = useMemo(() => new THREE.WebGLRenderTarget(640, 400, { samples: 4, type: THREE.HalfFloatType }), [])
  const classTex = useMemo(() => makeClassTexture(), [])
  const mats = useMemo(
    () => ({
      segTerrain: segTerrainMaterial(classTex),
      segRock: flatMaterial('#f6f1ea'),
      depth: depthMaterial(),
    }),
    [classTex],
  )
  const post = useMemo(() => {
    const s = new THREE.Scene()
    const m = postMaterial()
    m.uniforms.tMap.value = target.texture
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m)
    q.frustumCulled = false
    s.add(q)
    return { scene: s, mat: m, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }
  }, [target])
  const versions = useRef({ rocks: -1, terrain: -1 })
  const detectTimer = useRef(0)
  const tagged = useRef<{ obj: THREE.Object3D; tag: PerceptionTag }[]>([])
  const clear = useMemo(() => new THREE.Color(), [])

  useEffect(() => () => target.dispose(), [target])

  useFrame((state, dt) => {
    const { size } = state
    // Main view.
    gl.setRenderTarget(null)
    gl.setScissorTest(false)
    gl.setViewport(0, 0, size.width, size.height)
    gl.render(scene, camera)

    const el = document.getElementById(ROVERCAM_ELEMENT_ID)
    if (!el) return
    const rect = el.getBoundingClientRect()
    const cr = gl.domElement.getBoundingClientRect()
    const w = Math.round(rect.width)
    const h = Math.round(rect.height)
    if (w < 8 || h < 8 || rect.bottom < cr.top || rect.top > cr.bottom) return
    const x = Math.round(rect.left - cr.left)
    const y = Math.round(cr.bottom - rect.bottom)

    // Keep the segmentation class map in sync with the planner's cost grid.
    if (versions.current.rocks !== sim.version.rocks || versions.current.terrain !== sim.version.terrain) {
      versions.current = { rocks: sim.version.rocks, terrain: sim.version.terrain }
      fillClassTexture(classTex, sim.grid, ROVER.cautionSlopeDeg, ROVER.maxSlopeDeg)
    }

    const dpr = Math.min(gl.getPixelRatio(), 1.5)
    const tw = Math.min(1024, Math.round(w * dpr))
    const th = Math.min(768, Math.round(h * dpr))
    if (target.width !== tw || target.height !== th) target.setSize(tw, th)

    navcamPose(sim.rover, navcam.position, navcam.quaternion)
    navcam.aspect = w / h
    navcam.updateProjectionMatrix()
    navcam.updateMatrixWorld()

    const mode = useUI.getState().perception
    // Collect tagged objects once per frame (cheap: a few dozen nodes).
    tagged.current.length = 0
    scene.traverse((o) => {
      const tag = o.userData?.perc as PerceptionTag | undefined
      if (tag) tagged.current.push({ obj: o, tag })
    })
    const saved: Saved[] = []
    const swap = (o: THREE.Object3D, material: THREE.Material | null) => {
      const mesh = o as THREE.Mesh
      saved.push({ obj: o, material: mesh.material, visible: o.visible })
      if (material === null) o.visible = false
      else mesh.material = material
    }
    for (const { obj, tag } of tagged.current) {
      if (tag === 'rover' || tag === 'fx') swap(obj, null)
      else if (mode === 'segment') {
        if (tag === 'terrain') swap(obj, mats.segTerrain)
        else if (tag === 'rock') swap(obj, mats.segRock)
        else swap(obj, null)
      } else if (mode === 'depth') {
        if (tag === 'terrain' || tag === 'rock' || tag === 'pebble') swap(obj, mats.depth)
        else swap(obj, null)
      }
    }
    const fog = scene.fog
    if (mode !== 'detect') scene.fog = null
    gl.getClearColor(clear)
    const alpha = gl.getClearAlpha()
    gl.setClearColor(mode === 'detect' ? '#8a6a55' : '#050506', 1)
    gl.setRenderTarget(target)
    gl.clear()
    gl.render(scene, navcam)
    gl.setRenderTarget(null)
    gl.setClearColor(clear, alpha)
    scene.fog = fog
    for (let i = saved.length - 1; i >= 0; i--) {
      const s = saved[i]
      s.obj.visible = s.visible
      if (s.material) (s.obj as THREE.Mesh).material = s.material
    }

    post.mat.uniforms.uMode.value = mode === 'detect' ? 0 : mode === 'segment' ? 1 : 2
    post.mat.uniforms.uTime.value = state.clock.elapsedTime % 100
    gl.setViewport(x, y, w, h)
    gl.setScissor(x, y, w, h)
    gl.setScissorTest(true)
    gl.render(post.scene, post.cam)
    gl.setScissorTest(false)
    gl.setViewport(0, 0, size.width, size.height)

    detectTimer.current -= dt
    if (detectTimer.current <= 0) {
      detectTimer.current = 0.1
      useUI.getState().set({ detections: detect(navcam) })
    }
  }, 1)

  return null
}

const _v = new THREE.Vector3()

/** Project rock bounding boxes into the navcam; drop rocks hidden behind terrain. */
const detect = (cam: THREE.PerspectiveCamera): Detection[] => {
  const r = sim.rover
  const route = sim.remainingPath()
  const out: Detection[] = []
  const fx = Math.sin(r.heading)
  const fz = Math.cos(r.heading)
  for (const k of sim.rocks) {
    const dx = k.x - r.x
    const dz = k.z - r.z
    const dist = Math.hypot(dx, dz)
    if (dist > DETECT_RANGE || dx * fx + dz * fz < 0) continue
    const base = sim.terrain.height(k.x, k.z)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    let behind = false
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        for (const sy of [0, 1]) {
          _v.set(k.x + sx * k.r, base - 0.1 + sy * k.h * 1.15, k.z + sz * k.r).project(cam)
          if (_v.z > 1) behind = true
          minX = Math.min(minX, _v.x)
          maxX = Math.max(maxX, _v.x)
          minY = Math.min(minY, _v.y)
          maxY = Math.max(maxY, _v.y)
        }
    if (behind || maxX < -1 || minX > 1 || maxY < -1 || minY > 1) continue
    // Line-of-sight check against the heightfield, camera → rock top.
    const top = { x: k.x, y: base + k.h * 0.9, z: k.z }
    let occluded = false
    for (let i = 1; i < 24; i++) {
      const t = i / 24
      const px = cam.position.x + (top.x - cam.position.x) * t
      const pz = cam.position.z + (top.z - cam.position.z) * t
      const py = cam.position.y + (top.y - cam.position.y) * t
      if (sim.terrain.height(px, pz) > py + 0.05) {
        occluded = true
        break
      }
    }
    if (occluded) continue
    minX = Math.max(-1, minX)
    maxX = Math.min(1, maxX)
    minY = Math.max(-1, minY)
    maxY = Math.min(1, maxY)
    let onRoute = false
    const clear = k.r + ROVER.halfWidth + ROCK_MARGIN
    for (let i = 1; i < route.length && !onRoute; i++) onRoute = distToSegment(k, route[i - 1], route[i]) < clear
    out.push({
      id: k.id,
      x: ((minX + 1) / 2) * 100,
      y: ((1 - maxY) / 2) * 100,
      w: ((maxX - minX) / 2) * 100,
      h: ((maxY - minY) / 2) * 100,
      dist: Math.max(0, dist - k.r),
      onRoute,
      user: k.user,
    })
  }
  return out.sort((a, b) => a.dist - b.dist).slice(0, 14)
}
