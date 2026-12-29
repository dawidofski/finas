import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** The page may load only what is inside the app, and may connect to nothing at all. The app itself may, for one address, and only Stocks.java does. */
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; base-uri 'none'; form-action 'none'"
const csp = (): Plugin => ({ name: 'csp', apply: 'build', transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }] })

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)), base: './', plugins: [react(), csp()],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, target: 'es2022', modulePreload: false },
  server: { port: 5180, strictPort: true },
})
