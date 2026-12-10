import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Set by the Tauri CLI. The desktop app serves files from disk, so it skips the service worker.
const isTauri = Boolean(process.env.TAURI_ENV_PLATFORM)

// Tauri expects a fixed dev port and must not clear the terminal it shares with cargo.
export default defineConfig({
  plugins: [
    react(),
    !isTauri &&
      VitePWA({
        // Ask before switching to a new version, so a reload never surprises a writer.
        registerType: 'prompt',
        injectRegister: false, // registered in src/pwa.ts
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          name: 'Spanreed',
          short_name: 'Spanreed',
          description: 'A calm place to write fiction.',
          id: '/',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#FAF9F5',
          theme_color: '#FAF9F5',
          categories: ['productivity', 'books'],
          icons: [
            { src: '/icons/icon-256.png', sizes: '256x256', type: 'image/png' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
            {
              src: '/icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // The whole app (code, styles, fonts) is cached so it opens with no connection.
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          navigateFallback: '/index.html',
          // Never touch sync or auth traffic (it goes to another origin anyway).
          navigateFallbackDenylist: [/^\/api\//, /^\/sync\//],
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
  ],
  clearScreen: false,
  server: {
    // IPv4 loopback: reachable as both localhost and 127.0.0.1 (two origins with
    // separate storage, handy for testing sync between two "devices").
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
})
