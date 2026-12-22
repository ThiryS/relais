import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

const shared = { '@shared': resolve(import.meta.dirname, 'src/shared') }

export default defineConfig({
  main: {
    resolve: { alias: shared },
    // La version installée cherche ses mises à jour là où `npm run dist` range les installeurs.
    define: { __UPDATE_DIR__: JSON.stringify(resolve(import.meta.dirname, 'release')) }
  },
  preload: { resolve: { alias: shared } },
  renderer: {
    resolve: { alias: shared },
    plugins: [react()]
  }
})
