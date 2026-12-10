import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Tauri expects a fixed dev port and must not clear the terminal it shares with cargo.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    // IPv4 loopback: reachable as both localhost and 127.0.0.1 (two origins with
    // separate storage, handy for testing sync between two "devices").
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
})
