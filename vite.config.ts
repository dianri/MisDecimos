import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'child_process'
import path from 'path'
import packageJson from './package.json'

let commitHash = 'unknown'
try {
  commitHash = execSync('git rev-parse --short HEAD').toString().trim()
} catch {
  commitHash = 'dev'
}

const buildTime = new Date().toISOString()

function versionJsonPlugin() {
  return {
    name: 'misdecimos-version-json',
    configureServer(server: { middlewares: { use: (path: string, handler: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (body: string) => void }) => void) => void } }) {
      server.middlewares.use('/version.json', (_req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate')
        res.end(
          JSON.stringify(
            {
              version: packageJson.version,
              builtAt: new Date().toISOString(),
            },
            null,
            2
          )
        )
      })
    },
    generateBundle(this: { emitFile: (file: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            version: packageJson.version,
            builtAt: new Date().toISOString(),
          },
          null,
          2
        ),
      })
    },
  }
}

export default defineConfig({
  plugins: [
    react(),
    versionJsonPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.ico',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'logo-4mills.png',
        'badge-mono.png',
        'push-sw.js',
        'pwa-192x192.png',
        'pwa-512x512.png',
        'pwa-maskable-512x512.png',
      ],
      manifest: {
        id: '/',
        name: 'Mis Décimos',
        short_name: 'Mis Décimos',
        description: 'Custodia compartida y reparto de décimos de Lotería Nacional',
        theme_color: '#2E6146',
        background_color: '#F7F9F7',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        related_applications: [
          {
            platform: 'webapp',
            url: 'https://www.misdecimos.es/manifest.webmanifest'
          }
        ],
        icons: [
          {
            src: '/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [
          /^\/version\.json/,
          /^\/assets\//,
          /^\/sw\.js/,
          /^\/workbox-.*\.js/,
        ],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp}'],
        importScripts: ['/push-sw.js']
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __COMMIT_HASH__: JSON.stringify(commitHash),
    __BUILD_TIME__: JSON.stringify(buildTime)
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('@supabase/supabase-js') || id.includes('@supabase/')) {
              return 'vendor-supabase'
            }
            // El escáner va aparte y se carga bajo demanda (LazyBarcodeScannerModal);
            // el QR de invitaciones (qrcode.react) es pequeño y se usa en pantallas normales.
            if (id.includes('html5-qrcode')) {
              return 'vendor-scanner'
            }
            if (id.includes('qrcode.react')) {
              return 'vendor-qrcode'
            }
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/react-router-dom/') ||
              id.includes('/scheduler/')
            ) {
              return 'vendor-react'
            }
          }
        }
      }
    }
  }
})
