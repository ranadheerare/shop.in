import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { hosting } from './hosting.config.ts'

// `vite dev` serves at "/" so local and Arena previews work; production builds use the
// GitHub Pages sub-path from hosting.config.ts. allowedHosts lets the preview proxy in.
export default defineConfig(({ command }) => ({
  base: command === 'build' ? hosting.basePath : '/',
  plugins: [react(), tailwindcss()],
  server: { host: true, allowedHosts: true },
  preview: { host: true, allowedHosts: true },
}))
