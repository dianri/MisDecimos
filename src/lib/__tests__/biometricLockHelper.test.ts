import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
  WEBAUTHN_RETRY_SETTLE_MS,
  abortActiveWebAuthnRequest,
  describeWebAuthnError,
  hasPendingWebAuthnRequest,
  prepareWebAuthnAbortSignal,
  settleWebAuthnRequest,
  shouldWaitBeforeWebAuthn,
  base64UrlToBuffer,
  bufferToBase64Url,
  buildRegisterCredentialOptions,
  buildVerifyCredentialOptions,
  clearBiometricLockConfig,
  getBiometricLockStorageKey,
  hasBiometricCredential,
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

test('buildVerifyCredentialOptions - no restringe la llave (sin allowCredentials ni transports internal) para que Android consulte a Bitwarden', () => {
  const options = buildVerifyCredentialOptions(undefined, 'www.misdecimos.es')
  const publicKey = options.publicKey

  assert.ok(publicKey)
  assert.equal('allowCredentials' in publicKey, false)
  assert.equal(JSON.stringify(publicKey).includes('internal'), false)
  assert.equal(publicKey.userVerification, 'required')
  assert.equal(publicKey.rpId, 'misdecimos.es')
  assert.equal(publicKey.timeout, 60_000)
  assert.ok(publicKey.challenge instanceof Uint8Array && publicKey.challenge.length === 32)
})

test('buildVerifyCredentialOptions - omite rpId en localhost y propaga la señal de cancelación', () => {
  const controller = new AbortController()
  const options = buildVerifyCredentialOptions(controller.signal, 'localhost')
  assert.equal(options.publicKey && 'rpId' in options.publicKey, false)
  assert.equal(options.signal, controller.signal)
})

test('buildRegisterCredentialOptions - exige llave descubrible (residentKey required)', () => {
  const opts = buildRegisterCredentialOptions('u1', 'Dian', 'www.misdecimos.es')
  assert.equal(opts.publicKey?.authenticatorSelection?.residentKey, 'required')
  assert.equal(opts.publicKey?.authenticatorSelection?.requireResidentKey, true)
})

test('readBiometricLockConfig y hasBiometricCredential - admiten bloqueo solo con código (credentialId vacío)', () => {
  const mem = new Map<string, string>()
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }
  writeBiometricLockConfig(
    'u-pin',
    { enabled: true, credentialId: '', timeoutMs: 60_000, updatedAt: '2026-12-02T10:00:00.000Z' },
    storage
  )
  const cfg = readBiometricLockConfig('u-pin', storage)
  assert.ok(cfg)
  assert.equal(cfg.enabled, true)
  assert.equal(hasBiometricCredential(cfg), false)
  assert.equal(hasBiometricCredential({ ...cfg, credentialId: 'abc' }), true)
  assert.equal(hasBiometricCredential(null), false)
})

test('buildRegisterCredentialOptions - omite rp.id en localhost y lo incluye en producción', () => {
  const localOpts = buildRegisterCredentialOptions('u1', 'Dian', 'localhost')
  assert.equal(localOpts.publicKey?.rp.id, undefined)
  assert.equal(localOpts.publicKey?.authenticatorSelection?.authenticatorAttachment, 'platform')
  assert.equal(localOpts.publicKey?.authenticatorSelection?.userVerification, 'required')

  // En producción el rp.id es el dominio registrable: la misma llave vale en el apex y en www
  const wwwOpts = buildRegisterCredentialOptions('u1', 'Dian', 'www.misdecimos.es')
  assert.equal(wwwOpts.publicKey?.rp.id, 'misdecimos.es')
  const apexOpts = buildRegisterCredentialOptions('u1', 'Dian', 'misdecimos.es')
  assert.equal(apexOpts.publicKey?.rp.id, 'misdecimos.es')

  // Otros hosts (previews de Vercel) usan su propio hostname
  const previewOpts = buildRegisterCredentialOptions('u1', 'Dian', 'misdecimos-git-develop-dianrie.vercel.app')
  assert.equal(previewOpts.publicKey?.rp.id, 'misdecimos-git-develop-dianrie.vercel.app')
})

test('mapWebAuthnErrorMessage e isWebAuthnNotAllowedError - traducen errores nativos WebAuthn', () => {
  const notAllowed = Object.assign(new Error('denied'), { name: 'NotAllowedError' })
  const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' })
  const notSupported = Object.assign(new Error('unsupported'), { name: 'NotSupportedError' })
  const security = Object.assign(new Error('insecure'), { name: 'SecurityError' })

  assert.equal(isWebAuthnNotAllowedError(notAllowed), true)
  assert.equal(isWebAuthnNotAllowedError(aborted), false)

  assert.ok(mapWebAuthnErrorMessage(notAllowed).includes('código de 4 dígitos'))
  assert.ok(mapWebAuthnErrorMessage(aborted).includes('interrumpida'))
  assert.ok(mapWebAuthnErrorMessage(notSupported).includes('no soporta'))
  assert.ok(mapWebAuthnErrorMessage(security).includes('HTTPS'))
  assert.ok(mapWebAuthnErrorMessage(new Error('other')).includes('No se pudo completar'))
})


test('mapWebAuthnErrorMessage - traduce los errores habituales de Android / Bitwarden', () => {
  const err = (name: string) => Object.assign(new Error(name), { name })
  assert.ok(mapWebAuthnErrorMessage(err('InvalidStateError')).includes('en curso'))
  assert.ok(mapWebAuthnErrorMessage(err('UnknownError')).includes('Bitwarden'))
  assert.ok(mapWebAuthnErrorMessage(err('ConstraintError')).includes('no admite'))
  assert.ok(mapWebAuthnErrorMessage(err('NoCredentialError')).includes('ninguna llave'))
  const notReadable = mapWebAuthnErrorMessage(err('NotReadableError'))
  assert.ok(notReadable.includes('servicio preferido') && notReadable.includes('autocompletado'))
})

test('describeWebAuthnError - devuelve «Nombre: mensaje» acotado para diagnóstico', () => {
  const e = Object.assign(new Error('A request is already pending.'), { name: 'InvalidStateError' })
  assert.equal(describeWebAuthnError(e), 'InvalidStateError: A request is already pending.')
  assert.equal(describeWebAuthnError(null), '')
  assert.equal(describeWebAuthnError('texto'), 'texto')
  const long = Object.assign(new Error('x'.repeat(400)), { name: 'UnknownError' })
  assert.ok(describeWebAuthnError(long).length <= 160)
})

test('prepare/settle/abort WebAuthn - indica cuándo esperar antes de una nueva petición', () => {
  prepareWebAuthnAbortSignal()
  abortActiveWebAuthnRequest()
  assert.equal(hasPendingWebAuthnRequest(), false)
  // Tras cancelar una petición, hay que esperar el margen de asentamiento
  assert.equal(shouldWaitBeforeWebAuthn(), true)
  assert.equal(shouldWaitBeforeWebAuthn(Date.now() + WEBAUTHN_RETRY_SETTLE_MS + 1), false)

  const first = prepareWebAuthnAbortSignal()
  assert.equal(hasPendingWebAuthnRequest(), true)
  assert.equal(shouldWaitBeforeWebAuthn(Date.now() + 10_000), true)

  const second = prepareWebAuthnAbortSignal()
  assert.equal(first.aborted, true)
  assert.equal(second.aborted, false)

  // Liberar con una señal antigua no afecta a la petición activa
  settleWebAuthnRequest(first)
  assert.equal(hasPendingWebAuthnRequest(), true)

  settleWebAuthnRequest(second)
  assert.equal(hasPendingWebAuthnRequest(), false)
  assert.equal(shouldWaitBeforeWebAuthn(Date.now() + WEBAUTHN_RETRY_SETTLE_MS + 1), false)
})
