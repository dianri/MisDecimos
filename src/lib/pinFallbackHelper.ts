import { clearBiometricLockConfig, getBiometricLockStorageKey } from './biometricLockHelper.ts'

/**
 * Código de respaldo de 4 dígitos para el bloqueo local de la app.
 *
 * Se guarda solo en este dispositivo (localStorage) como hash SHA-256 con un
 * salt aleatorio por usuario, junto con el contador de intentos fallidos.
 * Un PIN de 4 dígitos tiene solo 10.000 combinaciones: la protección real es el
 * límite de intentos (PIN_MAX_ATTEMPTS), tras el cual se cierra la sesión.
 */

export const PIN_STORAGE_PREFIX = 'misdecimos_biometric_pin_'
export const PIN_MAX_ATTEMPTS = 5

export interface StoredPinRecord {
  salt: string
  hash: string
  updatedAt: string
  failedAttempts: number
}

export interface PinAttemptResult {
  ok: boolean
  remainingAttempts: number
  locked: boolean
}

type ReadStorage = Pick<Storage, 'getItem'>
type WriteStorage = Pick<Storage, 'setItem'>
type RemoveStorage = Pick<Storage, 'removeItem'>
type FullStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function resolveStorage<T>(storage?: T | null): T | null {
  if (storage) return storage
  try {
    if (typeof window !== 'undefined' && 'localStorage' in window) {
      return window.localStorage as unknown as T
    }
  } catch {
    // Almacenamiento bloqueado (modo privado o permisos)
  }
  return null
}

export function getPinStorageKey(userId: string): string {
  return `${PIN_STORAGE_PREFIX}${userId}`
}

export function isValidFourDigitPin(pin: string): boolean {
  return typeof pin === 'string' && /^\d{4}$/.test(pin)
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0')
  }
  return hex
}

export function generatePinSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return bytesToHex(bytes)
}

/**
 * SHA-256 hexadecimal de `${salt}:${pin}`.
 */
export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return bytesToHex(new Uint8Array(digest))
}

/** Comparación en tiempo constante de dos cadenas hexadecimales. */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/**
 * Prepara el registro del PIN sin guardarlo (para no dejar configuraciones a
 * medias si el usuario cancela la activación).
 */
export async function buildPinRecord(pin: string, now: Date = new Date()): Promise<StoredPinRecord> {
  if (!isValidFourDigitPin(pin)) {
    throw new Error('El código debe tener exactamente 4 dígitos.')
  }
  const salt = generatePinSalt()
  const hash = await hashPinWithSalt(pin, salt)
  return { salt, hash, updatedAt: now.toISOString(), failedAttempts: 0 }
}

export function writePinRecord(
  userId: string,
  record: StoredPinRecord,
  storage?: WriteStorage | null
): void {
  if (!userId) return
  const target = resolveStorage(storage)
  if (!target) return
  try {
    target.setItem(getPinStorageKey(userId), JSON.stringify(record))
  } catch {
    // Ignorar errores de cuota o almacenamiento privado
  }
}

export function readPinRecord(userId: string, storage?: ReadStorage | null): StoredPinRecord | null {
  if (!userId) return null
  const target = resolveStorage(storage)
  if (!target) return null
  try {
    const raw = target.getItem(getPinStorageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<StoredPinRecord>
    if (
      typeof parsed.salt !== 'string' ||
      !parsed.salt ||
      typeof parsed.hash !== 'string' ||
      !/^[0-9a-f]{64}$/.test(parsed.hash)
    ) {
      return null
    }
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      failedAttempts:
        typeof parsed.failedAttempts === 'number' && Number.isFinite(parsed.failedAttempts)
          ? Math.max(0, Math.floor(parsed.failedAttempts))
          : 0,
    }
  } catch {
    return null
  }
}

export function hasUserPin(userId: string, storage?: ReadStorage | null): boolean {
  return readPinRecord(userId, storage) !== null
}

export async function saveUserPinHash(
  userId: string,
  pin: string,
  storage?: WriteStorage | null
): Promise<void> {
  const record = await buildPinRecord(pin)
  writePinRecord(userId, record, storage)
}

/**
 * Comprueba el PIN sin modificar el contador de intentos.
 */
export async function verifyUserPin(
  userId: string,
  pin: string,
  storage?: ReadStorage | null
): Promise<boolean> {
  if (!isValidFourDigitPin(pin)) return false
  const record = readPinRecord(userId, storage)
  if (!record) return false
  const hash = await hashPinWithSalt(pin, record.salt)
  return constantTimeEqual(hash, record.hash)
}

export function getRemainingPinAttempts(userId: string, storage?: ReadStorage | null): number {
  const record = readPinRecord(userId, storage)
  if (!record) return PIN_MAX_ATTEMPTS
  return Math.max(0, PIN_MAX_ATTEMPTS - record.failedAttempts)
}

/**
 * Intento de desbloqueo con PIN que cuenta los fallos. Un acierto reinicia el
 * contador. Al llegar a PIN_MAX_ATTEMPTS devuelve `locked: true`: quien llama
 * debe borrar el bloqueo y cerrar la sesión.
 */
export async function attemptPinUnlock(
  userId: string,
  pin: string,
  storage?: FullStorage | null
): Promise<PinAttemptResult> {
  const record = readPinRecord(userId, storage)
  if (!record) {
    return { ok: false, remainingAttempts: 0, locked: true }
  }
  if (record.failedAttempts >= PIN_MAX_ATTEMPTS) {
    return { ok: false, remainingAttempts: 0, locked: true }
  }

  const ok = isValidFourDigitPin(pin)
    ? constantTimeEqual(await hashPinWithSalt(pin, record.salt), record.hash)
    : false

  if (ok) {
    writePinRecord(userId, { ...record, failedAttempts: 0 }, storage)
    return { ok: true, remainingAttempts: PIN_MAX_ATTEMPTS, locked: false }
  }

  const failedAttempts = record.failedAttempts + 1
  writePinRecord(userId, { ...record, failedAttempts }, storage)
  const remainingAttempts = Math.max(0, PIN_MAX_ATTEMPTS - failedAttempts)
  return { ok: false, remainingAttempts, locked: remainingAttempts === 0 }
}

export function clearUserPinHash(userId: string, storage?: RemoveStorage | null): void {
  if (!userId) return
  const target = resolveStorage(storage)
  if (!target) return
  try {
    target.removeItem(getPinStorageKey(userId))
  } catch {
    // Ignorar errores de almacenamiento
  }
}

/**
 * Borra el PIN y la configuración de bloqueo. Sin userId, borra los de todos los
 * usuarios de este dispositivo.
 */
export function clearAllBiometricSecurityState(
  userId?: string,
  storage?: (RemoveStorage & Partial<Pick<Storage, 'key' | 'length'>>) | null
): void {
  const target = resolveStorage(storage)
  if (userId) {
    clearUserPinHash(userId, target)
    clearBiometricLockConfig(userId, target)
    return
  }
  if (!target || typeof target.key !== 'function' || typeof target.length !== 'number') return
  const keys: string[] = []
  try {
    for (let i = 0; i < target.length; i++) {
      const k = target.key(i)
      if (k && (k.startsWith(PIN_STORAGE_PREFIX) || k.startsWith(getBiometricLockStorageKey('')))) {
        keys.push(k)
      }
    }
    for (const k of keys) target.removeItem(k)
  } catch {
    // Ignorar errores de almacenamiento
  }
}
