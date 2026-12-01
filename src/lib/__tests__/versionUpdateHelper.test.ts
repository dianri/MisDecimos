import test from 'node:test'
import assert from 'node:assert/strict'
import {
  AUTO_UPDATE_COOLDOWN_MS,
  AUTO_UPDATE_RELOAD_GUARD_KEY,
  canSafelyAutoReload,
  formatUpdatingToastMessage,
  hasAnyNewerVersion,
  isVersionPayload,
  parseSemVer,
  readLastAutoReloadAt,
  requiresAutomaticReload,
  writeLastAutoReloadAt,
} from '../versionUpdateHelper.ts'

test('parseSemVer - parsea versiones válidas con o sin prefijo v y rechaza inválidas', () => {
  assert.deepEqual(parseSemVer('1.10.2'), { major: 1, minor: 10, patch: 2 })
  assert.deepEqual(parseSemVer('v1.11.0'), { major: 1, minor: 11, patch: 0 })
  assert.deepEqual(parseSemVer('2.0.0-rc.1'), { major: 2, minor: 0, patch: 0 })

  assert.equal(parseSemVer(''), null)
  assert.equal(parseSemVer('1.10'), null)
  assert.equal(parseSemVer('1.10.x'), null)
  assert.equal(parseSemVer('abc'), null)
})

test('requiresAutomaticReload - devuelve true solo cuando sube Major o Minor', () => {
  // Sube Minor
  assert.equal(requiresAutomaticReload('1.10.2', '1.11.0'), true)
  assert.equal(requiresAutomaticReload('1.10.2', '1.11.5'), true)

  // Sube Major
  assert.equal(requiresAutomaticReload('1.10.2', '2.0.0'), true)

  // Solo sube Patch -> no fuerza recarga automática por version.json (lo gestiona SW en segundo plano)
  assert.equal(requiresAutomaticReload('1.10.2', '1.10.3'), false)

  // Misma versión o versión anterior -> false
  assert.equal(requiresAutomaticReload('1.11.0', '1.11.0'), false)
  assert.equal(requiresAutomaticReload('1.11.0', '1.10.9'), false)
  assert.equal(requiresAutomaticReload('2.0.0', '1.99.99'), false)
})

test('hasAnyNewerVersion - detecta cualquier incremento SemVer incluyendo Patch', () => {
  assert.equal(hasAnyNewerVersion('1.10.2', '1.10.3'), true)
  assert.equal(hasAnyNewerVersion('1.10.2', '1.11.0'), true)
  assert.equal(hasAnyNewerVersion('1.10.2', '2.0.0'), true)
  assert.equal(hasAnyNewerVersion('1.10.2', '1.10.2'), false)
  assert.equal(hasAnyNewerVersion('1.10.2', '1.9.9'), false)
})

test('canSafelyAutoReload - bloquea recarga con modal abierto, input activo o cooldown < 30s', () => {
  const now = 1_700_000_000_000

  assert.equal(
    canSafelyAutoReload({
      now,
      lastReloadAt: null,
      hasOpenModal: false,
      isEditingInput: false,
    }),
    true
  )

  // Modal abierto -> bloquea
  assert.equal(
    canSafelyAutoReload({
      now,
      lastReloadAt: null,
      hasOpenModal: true,
      isEditingInput: false,
    }),
    false
  )

  // Usuario escribiendo en un input -> bloquea
  assert.equal(
    canSafelyAutoReload({
      now,
      lastReloadAt: null,
      hasOpenModal: false,
      isEditingInput: true,
    }),
    false
  )

  // Dentro de la ventana anti-bucle de 30s -> bloquea
  assert.equal(
    canSafelyAutoReload({
      now,
      lastReloadAt: now - (AUTO_UPDATE_COOLDOWN_MS - 500),
      hasOpenModal: false,
      isEditingInput: false,
    }),
    false
  )

  // Pasados 30s -> permite recargar
  assert.equal(
    canSafelyAutoReload({
      now,
      lastReloadAt: now - AUTO_UPDATE_COOLDOWN_MS,
      hasOpenModal: false,
      isEditingInput: false,
    }),
    true
  )
})

test('readLastAutoReloadAt / writeLastAutoReloadAt - persisten timestamp en storage simulado', () => {
  const mem = new Map<string, string>()
  const mockStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
  }

  assert.equal(readLastAutoReloadAt(mockStorage), null)

  writeLastAutoReloadAt(123456789, mockStorage)
  assert.equal(mem.get(AUTO_UPDATE_RELOAD_GUARD_KEY), '123456789')
  assert.equal(readLastAutoReloadAt(mockStorage), 123456789)
})

test('isVersionPayload y formatUpdatingToastMessage', () => {
  assert.equal(isVersionPayload({ version: '1.11.0', builtAt: '2026-12-01T20:00:00Z' }), true)
  assert.equal(isVersionPayload({ version: 'invalid' }), false)
  assert.equal(isVersionPayload(null), false)

  assert.equal(
    formatUpdatingToastMessage('1.11.0'),
    'Actualizando Mis Décimos a la versión 1.11.0...'
  )
})
