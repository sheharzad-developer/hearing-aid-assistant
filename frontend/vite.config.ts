/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// In development, /api requests are proxied to the FastAPI backend.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // jsPDF is only imported lazily (on "Download PDF Report"), so the dev server would otherwise discover it on
  // first click, re-bundle dependencies and reload the page. Pre-bundle it at startup instead (dev only).
  optimizeDeps: { include: ['jspdf'] },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Browser tests in e2e/ run under Playwright, not Vitest.
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
})
