import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildInviteShareUrl } from '../shareHelper.ts'
import { parseRouteFromPath } from '../../hooks/useAndroidBackNavigation.ts'

test('vercel.json - configura reescritura SPA hacia /index.html y cabeceras no-store para version.json e index.html', () => {
  const raw = readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8')
  const config = JSON.parse(raw) as {
    rewrites?: Array<{ source: string; destination: string }>
    headers?: Array<{
      source: string
      headers: Array<{ key: string; value: string }>
    }>
  }

  assert.deepEqual(config.rewrites, [
    {
      source: '/(.*)',
      destination: '/index.html',
    },
  ])

  const noStoreRule = config.headers?.find(
    (entry) => entry.source.includes('version\\.json') && entry.source.includes('index\\.html')
  )
  assert.ok(noStoreRule, 'Debe existir regla de cabeceras para version.json e index.html')
  assert.deepEqual(noStoreRule.headers, [
    {
      key: 'Cache-Control',
      value: 'no-store, no-cache, must-revalidate',
    },
  ])
})

test('vite.config.ts - configura navigateFallback y navigateFallbackDenylist en Workbox', () => {
  const viteConfig = readFileSync(resolve(process.cwd(), 'vite.config.ts'), 'utf8')
  assert.ok(viteConfig.includes("navigateFallback: '/index.html'"))
  assert.ok(viteConfig.includes('navigateFallbackDenylist'))
  assert.ok(viteConfig.includes('/^\\/version\\.json/'))
  assert.ok(viteConfig.includes('/^\\/assets\\//'))
  assert.ok(viteConfig.includes('/^\\/sw\\.js/'))
  assert.ok(viteConfig.includes('/^\\/workbox-.*\\.js/'))
})

test('buildInviteShareUrl - genera URL válida coincidente con las rutas de invitación de la app', () => {
  const url = buildInviteShareUrl('abc-token_123', 'https://misdecimos.dianrie.com/')
  assert.equal(url, 'https://misdecimos.dianrie.com/invite/abc-token_123')

  const inviteRegex = /\/(?:invite|reclamar|invitacion|claim)\/([a-zA-Z0-9_-]+)/
  const match = new URL(url).pathname.match(inviteRegex)
  assert.equal(match?.[1], 'abc-token_123')

  // Fallback de origen por defecto
  assert.equal(
    buildInviteShareUrl('xyz999'),
    'https://misdecimos.dianrie.com/invite/xyz999'
  )
})

test('parseRouteFromPath - resuelve rutas profundas SPA (/billetes/:id, /auditoria, /alertas, /perfil)', () => {
  assert.deepEqual(parseRouteFromPath('/billetes/ticket-123'), {
    tab: 'billetes',
    ticketId: 'ticket-123',
  })
  assert.deepEqual(parseRouteFromPath('/auditoria'), {
    tab: 'auditoria',
    ticketId: null,
  })
  assert.deepEqual(parseRouteFromPath('/alertas'), {
    tab: 'alertas',
    ticketId: null,
  })
  assert.deepEqual(parseRouteFromPath('/perfil'), {
    tab: 'perfil',
    ticketId: null,
  })
})
