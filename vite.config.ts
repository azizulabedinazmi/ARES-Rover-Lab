import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const NOTICE =
  '/*! ARES Rover Lab | Built by Azizul Abedin Azmi | https://azizulabedinazmi.dev | (c) 2026 All rights reserved. Unauthorized copying, modification or redistribution of this code is prohibited. */\n'

/** Stamps the ownership notice on every shipped file, after minification. */
const notice = (): Plugin => ({
  name: 'ownership-notice',
  apply: 'build',
  generateBundle(_, bundle) {
    for (const f of Object.values(bundle)) {
      if (f.type === 'chunk') f.code = NOTICE + f.code
      else if (f.fileName.endsWith('.css') && typeof f.source === 'string') f.source = NOTICE + f.source
    }
  },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), notice()],
  // Served at azizulabedinazmi.dev/ares-rover-lab (portfolio rewrite) and at the Vercel root (vercel.json).
  base: '/ares-rover-lab/',
  build: {
    // Closed source: ship minified bundles only, never source maps.
    sourcemap: false,
    minify: true,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
