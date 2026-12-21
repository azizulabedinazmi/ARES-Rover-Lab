// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { WORLD_SIZE } from '../sim/config'
import { createNoise2D, smoothstep } from '../sim/noise'
import type { Terrain as TerrainData } from '../sim/terrain'
import { makeDetailTexture } from './materials'
import { actions } from '../state/actions'
import { cursor } from './cursor'

const SEGMENTS = 380

const C = {
  dust: new THREE.Color('#a86a4b'),
  paleDust: new THREE.Color('#c9997a'),
  rust: new THREE.Color('#8a4630'),
  basalt: new THREE.Color('#4f3329'),
  dark: new THREE.Color('#2f211c'),
  strataA: new THREE.Color('#b8714a'),
  strataB: new THREE.Color('#d6a27c'),
  strataC: new THREE.Color('#874029'),
}

export const buildTerrainGeometry = (t: TerrainData) => {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, SEGMENTS, SEGMENTS)
  geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const tint = createNoise2D(t.seed + 555)
  const tint2 = createNoise2D(t.seed + 777)
  const col = new THREE.Color()
  const tmp = new THREE.Color()

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const z = pos.getZ(i)
    const h = t.height(x, z)
    pos.setY(i, h)

    const slope = t.slopeDeg(x, z)
    const wall = t.wallFactor(x, z)
    const n = tint(x / 22, z / 22) * 0.5 + 0.5
    const n2 = tint2(x / 6, z / 6) * 0.5 + 0.5

    // Floor: dust with paler wind-blown patches, darker basalt on slopes.
    col.copy(C.dust).lerp(C.paleDust, smoothstep(0.55, 0.85, n) * 0.7)
    col.lerp(C.rust, smoothstep(0.2, 0.0, n) * 0.5)
    col.lerp(C.basalt, smoothstep(10, 28, slope) * 0.75)
    col.lerp(C.dark, smoothstep(26, 40, slope) * 0.5)

    // Canyon walls: horizontal sedimentary strata keyed on height.
    if (wall > 0.02) {
      const band = Math.sin(h * 1.35 + tint(x / 40, z / 40) * 1.5)
      const band2 = Math.sin(h * 3.7)
      tmp.copy(C.strataA).lerp(C.strataB, smoothstep(0.2, 0.8, band) * 0.8).lerp(C.strataC, smoothstep(0.3, 0.9, band2) * 0.35)
      tmp.lerp(C.basalt, smoothstep(30, 55, slope) * 0.35)
      col.lerp(tmp, smoothstep(0.02, 0.35, wall))
    }
    const v = 0.9 + n2 * 0.18
    colors[i * 3] = col.r * v
    colors[i * 3 + 1] = col.g * v
    colors[i * 3 + 2] = col.b * v
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

export const Terrain = ({ data }: { data: TerrainData }) => {
  const geo = useMemo(() => buildTerrainGeometry(data), [data])
  const detail = useMemo(() => {
    const t = makeDetailTexture()
    t.repeat.set(WORLD_SIZE / 3.2, WORLD_SIZE / 3.2)
    return t
  }, [])
  const down = useRef<{ x: number; y: number } | null>(null)

  const onDown = (e: ThreeEvent<PointerEvent>) => {
    down.current = { x: e.clientX, y: e.clientY }
  }
  const onUp = (e: ThreeEvent<PointerEvent>) => {
    const d = down.current
    down.current = null
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || e.button !== 0) return
    e.stopPropagation()
    actions.clickGround(e.point.x, e.point.z)
  }
  const onMove = (e: ThreeEvent<PointerEvent>) => {
    cursor.visible = true
    cursor.x = e.point.x
    cursor.z = e.point.z
  }

  return (
    <mesh
      geometry={geo}
      receiveShadow
      userData={{ perc: 'terrain' }}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerMove={onMove}
      onPointerOut={() => (cursor.visible = false)}
    >
      <meshStandardMaterial vertexColors map={detail} bumpMap={detail} bumpScale={1.6} roughness={0.96} metalness={0} />
    </mesh>
  )
}
