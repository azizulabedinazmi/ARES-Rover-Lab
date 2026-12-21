// ARES Rover Lab · Built by Azizul Abedin Azmi · https://azizulabedinazmi.dev
// Copyright (c) 2026 Azizul Abedin Azmi. All rights reserved. See LICENSE.
import * as THREE from 'three'
import { GRID, SITE_SIZE } from '../sim/config'
import type { CostGrid } from '../sim/planner'
import type { Rock } from '../sim/terrain'
import { mulberry32 } from '../sim/noise'

export const SUN_DIR = new THREE.Vector3(-0.55, 0.62, 0.42).normalize()
export const ACCENT = new THREE.Color('#ff6a2b')
export const ROUTE = new THREE.Color('#3ee6ff')

/** Tileable grain used as the terrain's detail map and bump map. */
export const makeDetailTexture = () => {
  const size = 256
  const data = new Uint8Array(size * size * 4)
  const rand = mulberry32(99)
  // Value noise at a few scales, wrapped so the tile repeats seamlessly.
  const layer = (cells: number) => {
    const g = Array.from({ length: cells * cells }, () => rand())
    return (x: number, y: number) => {
      const fx = (x / size) * cells
      const fy = (y / size) * cells
      const x0 = Math.floor(fx)
      const y0 = Math.floor(fy)
      const tx = fx - x0
      const ty = fy - y0
      const at = (i: number, j: number) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)]
      const sx = tx * tx * (3 - 2 * tx)
      const sy = ty * ty * (3 - 2 * ty)
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
      return a + (b - a) * sy
    }
  }
  const l1 = layer(8)
  const l2 = layer(32)
  const l3 = layer(128)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = 0.5 * l1(x, y) + 0.3 * l2(x, y) + 0.2 * l3(x, y)
      const speck = rand() > 0.985 ? -0.25 : 0
      const c = Math.max(0, Math.min(255, Math.round((0.72 + v * 0.3 + speck) * 255)))
      const k = (y * size + x) * 4
      data[k] = c
      data[k + 1] = c
      data[k + 2] = c
      data[k + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 8
  tex.needsUpdate = true
  return tex
}

export const skyMaterial = () =>
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uSun: { value: SUN_DIR.clone() } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
        vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 horizon = vec3(0.86, 0.58, 0.40);
        vec3 mid = vec3(0.66, 0.42, 0.30);
        vec3 zenith = vec3(0.22, 0.15, 0.13);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
        col = mix(col, zenith, smoothstep(0.18, 0.95, h));
        float s = max(dot(d, normalize(uSun)), 0.0);
        // Mars-like halo: warm wide glow with a pale core around the sun.
        col += vec3(0.95, 0.74, 0.55) * pow(s, 6.0) * 0.35;
        col += vec3(0.80, 0.88, 1.0) * pow(s, 90.0) * 0.6;
        col += vec3(1.0) * smoothstep(0.9993, 0.9997, s);
        col = mix(col, horizon * 0.92, smoothstep(0.02, -0.15, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })

/** Glowing route ribbon with animated chevrons. uv.x is arc length in metres. */
export const routeMaterial = (color: THREE.Color, dashed = false) =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: color.clone() },
      uLength: { value: 1 },
      uDashed: { value: dashed ? 1 : 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uLength, uDashed, uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float across = abs(vUv.y - 0.5) * 2.0;
        float core = smoothstep(0.32, 0.0, across);
        float edge = smoothstep(1.0, 0.55, across) * 0.35;
        float a;
        if (uDashed > 0.5) {
          float dash = step(0.5, fract(vUv.x * 0.5));
          a = (core * 0.9 + edge * 0.4) * dash;
        } else {
          float v = fract(vUv.x * 0.42 - uTime * 0.9 + across * 0.32);
          float chev = smoothstep(0.0, 0.06, v) * smoothstep(0.26, 0.18, v) * smoothstep(0.95, 0.6, across);
          a = core * 0.75 + edge + chev * 0.9;
        }
        float fade = smoothstep(0.0, 2.0, vUv.x) * smoothstep(0.0, 3.0, uLength - vUv.x);
        gl_FragColor = vec4(uColor * a * uOpacity * mix(0.4, 1.0, fade), 1.0);
      }`,
  })

/** Dark, soft wheel-track ribbon. */
export const trackMaterial = () =>
  new THREE.MeshBasicMaterial({
    color: new THREE.Color('#3a1a10'),
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })

// ─────────────────────── perception override materials ───────────────────────

/** Class map texture from the planner's cost grid: R = class (0 free, 1 caution, 2 steep, 3 rock clearance). */
export const makeClassTexture = () => {
  const data = new Uint8Array(GRID * GRID * 4)
  const tex = new THREE.DataTexture(data, GRID, GRID, THREE.RGBAFormat)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  return tex
}

export const fillClassTexture = (tex: THREE.DataTexture, grid: CostGrid, cautionDeg: number, maxDeg: number) => {
  const d = tex.image.data as Uint8Array
  for (let k = 0; k < GRID * GRID; k++) {
    let c = 0
    if (grid.rock[k] > 0) c = 3
    else if (grid.slope[k] > maxDeg) c = 2
    else if (grid.slope[k] > cautionDeg) c = 1
    d[k * 4] = c * 60
    d[k * 4 + 3] = 255
  }
  tex.needsUpdate = true
}

export const segTerrainMaterial = (classTex: THREE.Texture) =>
  new THREE.ShaderMaterial({
    uniforms: { uClass: { value: classTex }, uSite: { value: SITE_SIZE }, uSun: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uClass; uniform float uSite; uniform vec3 uSun;
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec2 uv = (vW.xz + uSite * 0.5) / uSite;
        vec3 col;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) {
          col = vec3(0.16, 0.16, 0.18);
        } else {
          float c = floor(texture2D(uClass, uv).r * 255.0 / 60.0 + 0.5);
          if (c < 0.5) col = vec3(0.12, 0.78, 0.55);       // traversable
          else if (c < 1.5) col = vec3(0.98, 0.72, 0.18);  // caution slope
          else if (c < 2.5) col = vec3(0.95, 0.22, 0.20);  // hazardous slope
          else col = vec3(0.78, 0.30, 0.95);               // rock clearance
        }
        float lit = 0.55 + 0.45 * max(dot(normalize(vN), normalize(uSun)), 0.0);
        gl_FragColor = vec4(col * lit, 1.0);
        #include <colorspace_fragment>
      }`,
  })

export const flatMaterial = (hex: string) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), fog: false })

/** Linear depth, near = bright. Works for instanced meshes too. */
export const depthMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { uFar: { value: 60 } },
    vertexShader: /* glsl */ `
      varying float vD;
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 mv = modelViewMatrix * p;
        vD = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFar; varying float vD;
      vec3 ramp(float t) {
        // near: white -> orange -> deep red -> black (far)
        vec3 a = vec3(1.0, 0.97, 0.92);
        vec3 b = vec3(1.0, 0.48, 0.16);
        vec3 c = vec3(0.42, 0.06, 0.08);
        vec3 d = vec3(0.02);
        if (t < 0.25) return mix(a, b, t / 0.25);
        if (t < 0.6) return mix(b, c, (t - 0.25) / 0.35);
        return mix(c, d, (t - 0.6) / 0.4);
      }
      void main() {
        float t = clamp(vD / uFar, 0.0, 1.0);
        float bands = 0.92 + 0.08 * step(0.5, fract(vD / 5.0));
        gl_FragColor = vec4(ramp(t) * bands, 1.0);
        #include <colorspace_fragment>
      }`,
  })

/** Draws the rover-cam render target into the picture-in-picture viewport. */
export const postMaterial = () =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { tMap: { value: null }, uMode: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform float uMode; uniform float uTime;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 7.0) * 43758.5453); }
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb;
        if (uMode < 0.5) {
          float g = dot(c, vec3(0.299, 0.587, 0.114));
          g = pow(clamp(g * 1.35, 0.0, 1.0), 0.8);
          g = smoothstep(0.03, 0.97, g);
          c = vec3(g);
          c += (hash(vUv * 900.0) - 0.5) * 0.07;
          c *= 0.96 + 0.04 * sin(vUv.y * 900.0);
        } else {
          c += (hash(vUv * 700.0) - 0.5) * 0.03;
        }
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q, q) * 0.9;
        gl_FragColor = vec4(c, 1.0);
      }`,
  })

export type PerceptionTag = 'terrain' | 'rock' | 'pebble' | 'rover' | 'fx' | 'route' | 'sky'

export const rockKey = (rocks: Rock[]) => rocks.map((r) => r.id).join(',')
