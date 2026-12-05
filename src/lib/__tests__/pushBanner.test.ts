import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { resolvePushBannerState } from '../pushBanner.ts'

test('resolvePushBannerState: botón solo si las notificaciones no están activadas', () => {
  assert.equal(resolvePushBannerState({ supported: true, permission: 'default', pushEnabled: false }), 'activate')
  assert.equal(resolvePushBannerState({ supported: true, permission: 'granted', pushEnabled: false }), 'activate')
  assert.equal(resolvePushBannerState({ supported: true, permission: 'default', pushEnabled: true }), 'activate')
  assert.equal(resolvePushBannerState({ supported: true, permission: 'granted', pushEnabled: true }), 'hidden')
  assert.equal(resolvePushBannerState({ supported: true, permission: 'denied', pushEnabled: false }), 'blocked')
  assert.equal(resolvePushBannerState({ supported: false, permission: 'default', pushEnabled: false }), 'hidden')
})

test('AlertsPage: botón «Activar» arriba que suscribe a Web Push', () => {
  const page = readFileSync(resolve(process.cwd(), 'src/pages/AlertsPage.tsx'), 'utf8')
  assert.ok(page.includes("pushBannerState === 'activate'"))
  assert.ok(page.includes('subscribeUserToPush(user.id)'))
  assert.ok(page.includes('<span>Activar</span>'))
  assert.ok(page.indexOf("pushBannerState === 'activate'") < page.indexOf('{actionMsg && ('), 'va arriba, antes de los avisos')
})
