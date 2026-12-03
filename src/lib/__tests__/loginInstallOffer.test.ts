import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  LOGIN_INSTALL_OFFER_NEVER_KEY,
  disableLoginInstallOffer,
  isLoginInstallOfferDisabled,
  shouldOfferInstallAtLogin,
} from '../pwaPromptDecision.ts'

test('shouldOfferInstallAtLogin - solo en navegador, sin app instalada y sin «No volver a mostrar»', () => {
  assert.equal(shouldOfferInstallAtLogin({ isStandalone: false, isInstalledDetected: false, isNeverShowChecked: false }), true)
  assert.equal(shouldOfferInstallAtLogin({ isStandalone: true, isInstalledDetected: false, isNeverShowChecked: false }), false)
  assert.equal(shouldOfferInstallAtLogin({ isStandalone: false, isInstalledDetected: true, isNeverShowChecked: false }), false)
  assert.equal(shouldOfferInstallAtLogin({ isStandalone: false, isInstalledDetected: false, isNeverShowChecked: true }), false)
})

test('«No volver a mostrar» se guarda en el dispositivo', () => {
  const mem = new Map<string, string>()
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
  assert.equal(isLoginInstallOfferDisabled(storage), false)
  disableLoginInstallOffer(storage)
  assert.equal(mem.get(LOGIN_INSTALL_OFFER_NEVER_KEY), 'true')
  assert.equal(isLoginInstallOfferDisabled(storage), true)
})

test('AppShell ya no muestra el aviso automático de instalación tras entrar', () => {
  const shell = readFileSync(resolve(process.cwd(), 'src/components/layout/AppShell.tsx'), 'utf8')
  assert.ok(!shell.includes('PwaInstallBanner'))
  assert.ok(!shell.includes('usePwaInstallPrompt'))
})
