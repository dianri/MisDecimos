import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PIN_MAX_ATTEMPTS,
  attemptPinUnlock,
  buildPinRecord,
  clearAllBiometricSecurityState,
  clearUserPinHash,
  constantTimeEqual,
  getPinStorageKey,
  getRemainingPinAttempts,
  hasUserPin,
  hashPinWithSalt,
  isValidFourDigitPin,
  readPinRecord,
  saveUserPinHash,
  verifyUserPin,
} from '../pinFallbackHelper.ts'
import { getBiometricLockStorageKey } from '../biometricLockHelper.ts'

function createMemoryStorage() {
  const mem = new Map<string, string>()
  return {
    mem,
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v)
    },
    removeItem: (k: string) => {
      mem.delete(k)
    },
    key: (i: number) => Array.from(mem.keys())[i] ?? null,
    get length() {
      return mem.size
    },
  }
}

test('isValidFourDigitPin - acepta exactamente 4 dígitos', () => {
  assert.equal(isValidFourDigitPin('1234'), true)
  assert.equal(isValidFourDigitPin('0492'), true)
  assert.equal(isValidFourDigitPin('0000'), true)

  assert.equal(isValidFourDigitPin('123'), false)
  assert.equal(isValidFourDigitPin('12345'), false)
  assert.equal(isValidFourDigitPin('12a4'), false)
  assert.equal(isValidFourDigitPin(''), false)
  assert.equal(isValidFourDigitPin(' 1234'), false)
  assert.equal(isValidFourDigitPin('١٢٣٤'), false)
})

test('hashPinWithSalt - SHA-256 hexadecimal determinista y dependiente del salt', async () => {
  const a = await hashPinWithSalt('1234', 'salt-a')
  const again = await hashPinWithSalt('1234', 'salt-a')
  const otherSalt = await hashPinWithSalt('1234', 'salt-b')
  const otherPin = await hashPinWithSalt('1235', 'salt-a')

  assert.match(a, /^[0-9a-f]{64}$/)
  assert.equal(a, again)
  assert.notEqual(a, otherSalt)
  assert.notEqual(a, otherPin)
  // SHA-256("salt-a:1234") calculado de forma independiente
  const expected = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('salt-a:1234')))
  )
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  assert.equal(a, expected)
})

test('constantTimeEqual - compara cadenas', () => {
  assert.equal(constantTimeEqual('abcd', 'abcd'), true)
  assert.equal(constantTimeEqual('abcd', 'abce'), false)
  assert.equal(constantTimeEqual('abc', 'abcd'), false)
})

test('saveUserPinHash y verifyUserPin - guarda hash con salt por usuario, nunca el PIN en claro', async () => {
  const storage = createMemoryStorage()
  await saveUserPinHash('u1', '0492', storage)

  const raw = storage.mem.get(getPinStorageKey('u1'))
  assert.ok(raw)
  assert.equal(raw.includes('0492'), false)

  const record = readPinRecord('u1', storage)
  assert.ok(record)
  assert.match(record.salt, /^[0-9a-f]{32}$/)
  assert.equal(record.failedAttempts, 0)
  assert.equal(hasUserPin('u1', storage), true)
  assert.equal(hasUserPin('u2', storage), false)

  assert.equal(await verifyUserPin('u1', '0492', storage), true)
  assert.equal(await verifyUserPin('u1', '0493', storage), false)
  assert.equal(await verifyUserPin('u1', '49', storage), false)
  assert.equal(await verifyUserPin('u2', '0492', storage), false)

  // Dos usuarios con el mismo PIN tienen hashes distintos (salt aleatorio)
  await saveUserPinHash('u2', '0492', storage)
  assert.notEqual(readPinRecord('u2', storage)?.hash, record.hash)
})

test('buildPinRecord - rechaza códigos inválidos', async () => {
  await assert.rejects(() => buildPinRecord('12a4'), /4 dígitos/)
  await assert.rejects(() => buildPinRecord('123'), /4 dígitos/)
})

test('attemptPinUnlock - cuenta fallos, reinicia con acierto y bloquea tras 5 intentos', async () => {
  const storage = createMemoryStorage()
  await saveUserPinHash('u1', '1234', storage)

  let result = await attemptPinUnlock('u1', '0000', storage)
  assert.deepEqual(result, { ok: false, remainingAttempts: PIN_MAX_ATTEMPTS - 1, locked: false })
  assert.equal(getRemainingPinAttempts('u1', storage), PIN_MAX_ATTEMPTS - 1)

  result = await attemptPinUnlock('u1', '1234', storage)
  assert.deepEqual(result, { ok: true, remainingAttempts: PIN_MAX_ATTEMPTS, locked: false })
  assert.equal(readPinRecord('u1', storage)?.failedAttempts, 0)

  for (let i = 1; i < PIN_MAX_ATTEMPTS; i++) {
    result = await attemptPinUnlock('u1', '9999', storage)
    assert.equal(result.locked, false)
    assert.equal(result.remainingAttempts, PIN_MAX_ATTEMPTS - i)
  }
  result = await attemptPinUnlock('u1', '9999', storage)
  assert.deepEqual(result, { ok: false, remainingAttempts: 0, locked: true })

  // Una vez agotados, ni el PIN correcto desbloquea
  result = await attemptPinUnlock('u1', '1234', storage)
  assert.equal(result.ok, false)
  assert.equal(result.locked, true)
})

test('attemptPinUnlock - sin PIN configurado no desbloquea', async () => {
  const storage = createMemoryStorage()
  const result = await attemptPinUnlock('nadie', '1234', storage)
  assert.equal(result.ok, false)
  assert.equal(result.locked, true)
})

test('readPinRecord - ignora registros corruptos', () => {
  const storage = createMemoryStorage()
  storage.setItem(getPinStorageKey('u1'), '{no-json')
  assert.equal(readPinRecord('u1', storage), null)
  storage.setItem(getPinStorageKey('u1'), JSON.stringify({ salt: 'x', hash: 'corto' }))
  assert.equal(readPinRecord('u1', storage), null)
})

test('clearUserPinHash y clearAllBiometricSecurityState - limpian PIN y configuración de bloqueo', async () => {
  const storage = createMemoryStorage()
  await saveUserPinHash('u1', '1234', storage)
  await saveUserPinHash('u2', '5678', storage)
  storage.setItem(getBiometricLockStorageKey('u1'), '{"enabled":true,"credentialId":""}')
  storage.setItem(getBiometricLockStorageKey('u2'), '{"enabled":true,"credentialId":"abc"}')
  storage.setItem('otra_clave', 'se conserva')

  clearUserPinHash('u2', storage)
  assert.equal(hasUserPin('u2', storage), false)

  clearAllBiometricSecurityState('u1', storage)
  assert.equal(hasUserPin('u1', storage), false)
  assert.equal(storage.getItem(getBiometricLockStorageKey('u1')), null)
  assert.ok(storage.getItem(getBiometricLockStorageKey('u2')))

  await saveUserPinHash('u3', '1111', storage)
  clearAllBiometricSecurityState(undefined, storage)
  assert.deepEqual(Array.from(storage.mem.keys()), ['otra_clave'])
})
