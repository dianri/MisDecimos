import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
  base64UrlToBuffer,
  bufferToBase64Url,
  buildRegisterCredentialOptions,
  buildVerifyCredentialOptions,
  clearBiometricLockConfig,
  getBiometricLockStorageKey,
  isWebAuthnNotAllowedError,
  mapWebAuthnErrorMessage,
  readBiometricLockConfig,
  shouldTriggerBiometricLock,
  writeBiometricLockConfig,
} from '../biometricLockHelper.ts'

test('shouldTriggerBiometricLock - arranque inicial y casos desactivados', () => {
  const now = 1_700_000_000_000

  // No autenticado o biometría desactivada -> nunca bloquea
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: false,
      isBiometricEnabled: true,
      isUnlockedInSession: false,
      lastBackgroundAt: null,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    false
  )
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: false,
      isUnlockedInSession: false,
      lastBackgroundAt: null,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    false
  )

  // Arranque inicial autenticado con biometría activa y sin desbloquear en sesión -> bloquea
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: false,
      lastBackgroundAt: null,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    true
  )

  // Ya desbloqueado en sesión y sin haber pasado a segundo plano -> no bloquea
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: true,
      lastBackgroundAt: null,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    false
  )
})

test('shouldTriggerBiometricLock - respeta el periodo de gracia de 60s al salir a WhatsApp', () => {
  const now = 1_700_000_100_000

  // Vuelve tras 10 segundos (ej. compartir invitación por WhatsApp) -> NO pide huella
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: true,
      lastBackgroundAt: now - 10_000,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    false
  )

  // Vuelve tras 59 segundos -> NO pide huella
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: true,
      lastBackgroundAt: now - 59_000,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    false
  )

  // Vuelve tras 60 segundos exactos o más -> SÍ bloquea y pide huella
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: true,
      lastBackgroundAt: now - 60_000,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    true
  )
  assert.equal(
    shouldTriggerBiometricLock({
      isAuthenticated: true,
      isBiometricEnabled: true,
      isUnlockedInSession: true,
      lastBackgroundAt: now - 180_000,
      now,
      gracePeriodMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    }),
    true
  )
})

test('bufferToBase64Url y base64UrlToBuffer - conversión reversible sin pérdida', () => {
  const original = new Uint8Array([0, 1, 2, 127, 128, 254, 255, 42, 99, 180])
  const encoded = bufferToBase64Url(original)

  assert.ok(!encoded.includes('+'))
  assert.ok(!encoded.includes('/'))
  assert.ok(!encoded.includes('='))

  const decoded = new Uint8Array(base64UrlToBuffer(encoded))
  assert.deepEqual(decoded, original)
})

test('read/write/clearBiometricLockConfig - gestiona preferencias por usuario en storage simulado', () => {
  const mem = new Map<string, string>()
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
    removeItem: (k: string) => {
      mem.delete(k)
    },
  }

  const userId = 'user-123'
  assert.equal(readBiometricLockConfig(userId, storage), null)

  writeBiometricLockConfig(
    userId,
    {
      enabled: true,
      credentialId: 'cred-abc',
      timeoutMs: 60_000,
      updatedAt: '2026-12-01T22:00:00.000Z',
    },
    storage
  )

  assert.ok(mem.has(getBiometricLockStorageKey(userId)))
  const loaded = readBiometricLockConfig(userId, storage)
  assert.deepEqual(loaded, {
    enabled: true,
    credentialId: 'cred-abc',
    timeoutMs: 60_000,
    updatedAt: '2026-12-01T22:00:00.000Z',
  })

  clearBiometricLockConfig(userId, storage)
  assert.equal(readBiometricLockConfig(userId, storage), null)
})

test('buildVerifyCredentialOptions - omite transports: ["internal"] para compatibilidad con Bitwarden y Credential Manager', () => {
  const credentialId = bufferToBase64Url(new Uint8Array([10, 20, 30, 40]))
  const options = buildVerifyCredentialOptions(credentialId)
  const allow = options.publicKey?.allowCredentials

  assert.ok(Array.isArray(allow) && allow.length === 1)
  assert.equal(allow[0].type, 'public-key')
  assert.equal('transports' in allow[0], false)
  assert.equal(options.publicKey?.userVerification, 'required')
})

test('buildRegisterCredentialOptions - omite rp.id en localhost y lo incluye en producción', () => {
  const localOpts = buildRegisterCredentialOptions('u1', 'Dian', 'localhost')
  assert.equal(localOpts.publicKey?.rp.id, undefined)
  assert.equal(localOpts.publicKey?.authenticatorSelection?.authenticatorAttachment, 'platform')
  assert.equal(localOpts.publicKey?.authenticatorSelection?.userVerification, 'required')

  const prodOpts = buildRegisterCredentialOptions('u1', 'Dian', 'misdecimos.dianrie.com')
  assert.equal(prodOpts.publicKey?.rp.id, 'misdecimos.dianrie.com')
})

test('mapWebAuthnErrorMessage e isWebAuthnNotAllowedError - traducen errores nativos WebAuthn', () => {
  const notAllowed = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
  const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' })
  const notSupported = Object.assign(new Error('unsupported'), { name: 'NotSupportedError' })
  const security = Object.assign(new Error('insecure'), { name: 'SecurityError' })

  assert.equal(isWebAuthnNotAllowedError(notAllowed), true)
  assert.equal(isWebAuthnNotAllowedError(aborted), false)

  assert.ok(mapWebAuthnErrorMessage(notAllowed).includes('cancelada'))
  assert.ok(mapWebAuthnErrorMessage(aborted).includes('interrumpida'))
  assert.ok(mapWebAuthnErrorMessage(notSupported).includes('no soporta'))
  assert.ok(mapWebAuthnErrorMessage(security).includes('HTTPS'))
  assert.ok(mapWebAuthnErrorMessage(new Error('other')).includes('No se pudo completar'))
})

