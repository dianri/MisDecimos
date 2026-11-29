import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluatePwaPromptDecision,
  isAndroidInAppBrowser,
  shouldShowLoginInstallButton,
} from '../pwaPromptDecision.ts'

const ANDROID_CHROME_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36'
const ANDROID_WHATSAPP_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36 WhatsApp/2.24.18'

test('pwaPromptDecision - mientras isPushPromptOpen === true no se dispara ni marca sesion', () => {
  const decision = evaluatePwaPromptDecision({
    isStandalone: false,
    isInstalled: false,
    isDismissed: false,
    isPushPromptOpen: true,
    isBlocked: false,
    shownInSession: false,
    promptCount: 0,
    hasNativePrompt: true,
    userAgent: ANDROID_CHROME_UA,
    platform: 'chromium',
  })

  assert.equal(decision.shouldOpen, false)
  assert.equal(decision.shouldMarkSessionShown, false)
  assert.equal(decision.mode, 'none')
  assert.equal(decision.reason, 'blocked_by_other_modal')
})

test('pwaPromptDecision - al cerrarse isPushPromptOpen en Android nuevo habilita nativo, guia manual o in-app browser', () => {
  const nativeDecision = evaluatePwaPromptDecision({
    isStandalone: false,
    isInstalled: false,
    isDismissed: false,
    isPushPromptOpen: false,
    isBlocked: false,
    shownInSession: false,
    promptCount: 0,
    hasNativePrompt: true,
    userAgent: ANDROID_CHROME_UA,
    platform: 'chromium',
  })
  assert.equal(nativeDecision.shouldOpen, true)
  assert.equal(nativeDecision.shouldMarkSessionShown, true)
  assert.equal(nativeDecision.mode, 'native')

  const manualAndroidDecision = evaluatePwaPromptDecision({
    isStandalone: false,
    isInstalled: false,
    isDismissed: false,
    isPushPromptOpen: false,
    isBlocked: false,
    shownInSession: false,
    promptCount: 0,
    hasNativePrompt: false,
    userAgent: ANDROID_CHROME_UA,
    platform: 'chromium',
  })
  assert.equal(manualAndroidDecision.shouldOpen, true)
  assert.equal(manualAndroidDecision.shouldMarkSessionShown, true)
  assert.equal(manualAndroidDecision.mode, 'manual_guide')

  assert.equal(isAndroidInAppBrowser(ANDROID_WHATSAPP_UA), true)
  assert.equal(isAndroidInAppBrowser(ANDROID_CHROME_UA), false)

  const inAppDecision = evaluatePwaPromptDecision({
    isStandalone: false,
    isInstalled: false,
    isDismissed: false,
    isPushPromptOpen: false,
    isBlocked: false,
    shownInSession: false,
    promptCount: 0,
    hasNativePrompt: false,
    userAgent: ANDROID_WHATSAPP_UA,
    platform: 'chromium',
  })
  assert.equal(inAppDecision.shouldOpen, true)
  assert.equal(inAppDecision.shouldMarkSessionShown, true)
  assert.equal(inAppDecision.mode, 'in_app_browser')
})

test('pwaPromptDecision - en modo isStandalone === true oculta banner automatico y boton en Login', () => {
  const decision = evaluatePwaPromptDecision({
    isStandalone: true,
    isInstalled: false,
    isDismissed: false,
    isPushPromptOpen: false,
    isBlocked: false,
    shownInSession: false,
    promptCount: 0,
    hasNativePrompt: true,
    userAgent: ANDROID_CHROME_UA,
    platform: 'chromium',
  })

  assert.equal(decision.shouldOpen, false)
  assert.equal(decision.shouldMarkSessionShown, false)
  assert.equal(decision.reason, 'already_installed')
  assert.equal(shouldShowLoginInstallButton(true), false)
  assert.equal(shouldShowLoginInstallButton(false), true)
})
