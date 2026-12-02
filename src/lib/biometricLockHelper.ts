import { resolveWebAuthnRpId } from './appDomain.ts'
export const BIOMETRIC_LOCK_STORAGE_PREFIX = 'misdecimos_biometric_lock_'
export const BIOMETRIC_LOCK_DEFAULT_GRACE_MS = 60_000
// 60 s: Bitwarden puede pedir desbloquear la caja fuerte antes de guardar o usar la llave
export const BIOMETRIC_WEBAUTHN_TIMEOUT_MS = 60_000
// Margen por encima del timeout WebAuthn para liberar la UI si el gestor de
// llaves (Credential Manager / Bitwarden) nunca responde.
export const BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS = 65_000
// Pausa tras cancelar una petición pendiente antes de lanzar otra: Android
// rechaza una petición nueva si la anterior aún no se ha cerrado. Es muy
// inferior a los ~5 s que dura la activación por gesto del usuario.
export const WEBAUTHN_RETRY_SETTLE_MS = 500
export const BIOMETRIC_LOCK_CHANGED_EVENT = 'misdecimos:biometric-lock-changed'

export interface BiometricLockConfig {
  enabled: boolean
  /** Vacío cuando el bloqueo es solo con código de 4 dígitos (sin huella). */
  credentialId: string
  timeoutMs: number
  updatedAt: string
}

export interface ShouldTriggerBiometricLockParams {
  isAuthenticated: boolean
  isBiometricEnabled: boolean
  isUnlockedInSession: boolean
  lastBackgroundAt: number | null
  now: number
  gracePeriodMs: number
}

let activeWebAuthnController: AbortController | null = null
let lastWebAuthnAbortAt = 0

/** Indica si hay una petición WebAuthn lanzada que aún no ha terminado. */
export function hasPendingWebAuthnRequest(): boolean {
  return activeWebAuthnController !== null
}

/**
 * Indica si hay que esperar antes de lanzar una petición nueva: hay otra en
 * curso o se canceló una hace menos de WEBAUTHN_RETRY_SETTLE_MS.
 */
export function shouldWaitBeforeWebAuthn(now: number = Date.now()): boolean {
  return hasPendingWebAuthnRequest() || now - lastWebAuthnAbortAt < WEBAUTHN_RETRY_SETTLE_MS
}

/**
 * Aborta cualquier solicitud WebAuthn pendiente anterior y crea un nuevo AbortController
 * para evitar bloqueos en Android Credential Manager / Bitwarden.
 */
export function prepareWebAuthnAbortSignal(): AbortSignal {
  if (activeWebAuthnController) {
    try {
      activeWebAuthnController.abort()
    } catch {
      // Ignorar si ya estaba abortado
    }
    lastWebAuthnAbortAt = Date.now()
  }
  activeWebAuthnController = new AbortController()
  return activeWebAuthnController.signal
}

/** Marca como terminada la petición asociada a `signal` (si sigue siendo la activa). */
export function settleWebAuthnRequest(signal: AbortSignal): void {
  if (activeWebAuthnController && activeWebAuthnController.signal === signal) {
    activeWebAuthnController = null
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function abortActiveWebAuthnRequest(): void {
  if (activeWebAuthnController) {
    try {
      activeWebAuthnController.abort()
    } catch {
      // Ignorar
    }
    activeWebAuthnController = null
    lastWebAuthnAbortAt = Date.now()
  }
}

export function getBiometricLockStorageKey(userId: string): string {
  return `${BIOMETRIC_LOCK_STORAGE_PREFIX}${userId}`
}

/** Indica si la configuración incluye una llave de acceso (huella) registrada. */
export function hasBiometricCredential(config: BiometricLockConfig | null | undefined): boolean {
  return Boolean(config?.enabled && config.credentialId)
}

/** rp.id: dominio registrable en producción (misdecimos.es) y ninguno en localhost. */
function resolveRpId(hostname?: string): string | undefined {
  return resolveWebAuthnRpId(hostname)
}

/**
 * Determina si debe mostrarse la pantalla de bloqueo biométrico:
 * - Al iniciar sesión/app si aún no se ha desbloqueado en esta sesión.
 * - Al volver de segundo plano si ha transcurrido >= gracePeriodMs (60s por defecto).
 */
export function shouldTriggerBiometricLock(
  params: ShouldTriggerBiometricLockParams
): boolean {
  if (!params.isAuthenticated || !params.isBiometricEnabled) {
    return false
  }

  if (!params.isUnlockedInSession) {
    return true
  }

  if (
    params.lastBackgroundAt !== null &&
    Number.isFinite(params.lastBackgroundAt) &&
    params.gracePeriodMs >= 0
  ) {
    return params.now - params.lastBackgroundAt >= params.gracePeriodMs
  }

  return false
}

/**
 * Serializa un ArrayBuffer o Uint8Array a Base64URL sin relleno '='.
 */
export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

/**
 * Deserializa una cadena Base64URL a ArrayBuffer.
 */
export function base64UrlToBuffer(base64Url: string): ArrayBuffer {
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/')
  const padLength = (4 - (normalized.length % 4)) % 4
  const padded = normalized + '='.repeat(padLength)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

/**
 * Construye de forma síncrona las opciones de registro WebAuthn.
 * Omite rp.id en localhost para compatibilidad en desarrollo local.
 */
export function buildRegisterCredentialOptions(
  userId: string,
  userLabel: string,
  hostname?: string,
  signal?: AbortSignal
): CredentialCreationOptions {
  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)

  const userBytes = new TextEncoder().encode(userId)
  const label = userLabel.trim() || 'Usuario Mis Décimos'
  const rpId = resolveRpId(hostname)
  const rp: PublicKeyCredentialRpEntity = rpId
    ? { name: 'Mis Décimos', id: rpId }
    : { name: 'Mis Décimos' }

  return {
    publicKey: {
      challenge,
      rp,
      user: {
        id: userBytes,
        name: label,
        displayName: label,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        // Llave «descubrible»: el gestor (Google o Bitwarden) la encuentra sin
        // que la app indique su identificador al desbloquear.
        residentKey: 'required',
        requireResidentKey: true,
      },
      timeout: BIOMETRIC_WEBAUTHN_TIMEOUT_MS,
    },
    ...(signal ? { signal } : {}),
  }
}

/**
 * Construye de forma síncrona las opciones de verificación WebAuthn.
 *
 * NO incluye `allowCredentials`: en Chrome para Android, una petición que
 * nombra una llave concreta se resuelve por la vía de Google Play Services, que
 * no consulta a gestores de terceros como Bitwarden («No hay llaves de acceso
 * disponibles»). Sin lista, la petición pasa por Credential Manager y aparecen
 * las llaves de todos los gestores. La app no valida la firma en un servidor
 * (solo exige verificación del usuario), así que no restringir la llave no
 * reduce la seguridad del bloqueo local.
 */
export function buildVerifyCredentialOptions(
  signal?: AbortSignal,
  hostname?: string
): CredentialRequestOptions {
  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)
  const rpId = resolveRpId(hostname)

  return {
    publicKey: {
      challenge,
      ...(rpId ? { rpId } : {}),
      userVerification: 'required',
      timeout: BIOMETRIC_WEBAUTHN_TIMEOUT_MS,
    },
    ...(signal ? { signal } : {}),
  }
}

/**
 * Detalle técnico breve del error («Nombre: mensaje») para mostrarlo en pantalla
 * y poder diagnosticar fallos de Android/Bitwarden que no tienen traducción.
 */
export function describeWebAuthnError(error: unknown): string {
  if (!error) return ''
  const name =
    typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name || '') : ''
  const message =
    typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : String(error)
  const detail = [name, message].filter(Boolean).join(': ')
  return detail.length > 160 ? `${detail.slice(0, 157)}...` : detail
}

export function isWebAuthnNotAllowedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  return (error as { name?: unknown }).name === 'NotAllowedError'
}

/**
 * Traduce errores nativos de WebAuthn a mensajes claros en español.
 */
export function mapWebAuthnErrorMessage(error: unknown): string {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : ''

  switch (name) {
    case 'NotAllowedError':
      return 'No se encontró la llave de acceso o se canceló la verificación. Reinténtalo o usa tu código de 4 dígitos.'
    case 'AbortError':
      return 'La solicitud biométrica fue interrumpida. Inténtalo de nuevo.'
    case 'NotSupportedError':
      return 'Este dispositivo o navegador no soporta llaves de acceso biométricas.'
    case 'SecurityError':
      return 'Contexto no seguro para biometría (requiere HTTPS).'
    case 'InvalidStateError':
      return 'Había otra solicitud de llave en curso o la llave ya existe. Espera un momento y reinténtalo.'
    case 'NotReadableError':
      // Android sin servicio de llaves activo («Ninguno») o mal enlazado tras
      // desinstalar o migrar un gestor como Bitwarden
      return 'Tu móvil no tiene un servicio de llaves de acceso activo. Abre Ajustes, busca «autocompletado» o «servicio preferido» y elige Google o tu gestor (por ejemplo, Bitwarden con el autocompletado activado). Después reinténtalo o usa el código de 4 dígitos.'
    case 'ConstraintError':
      return 'El gestor de llaves de este dispositivo no admite este tipo de llave. Usa el código de 4 dígitos.'
    case 'UnknownError':
      return 'El gestor de llaves (Google o Bitwarden) devolvió un error. Reinténtalo; si se repite, usa el código de 4 dígitos.'
    case 'TimeoutError':
      return 'Se agotó el tiempo de la huella. Reinténtalo.'
    case 'NoCredentialError':
      return 'El gestor de llaves no devolvió ninguna llave. Reinténtalo o usa el código de 4 dígitos.'
    default:
      return 'No se pudo completar la verificación biométrica. Inténtalo de nuevo.'
  }
}

export function readBiometricLockConfig(
  userId: string,
  storage?: Pick<Storage, 'getItem'> | null
): BiometricLockConfig | null {
  if (!userId) return null
  try {
    const target =
      storage ??
      (typeof window !== 'undefined' && 'localStorage' in window
        ? window.localStorage
        : null)
    if (!target) return null
    const raw = target.getItem(getBiometricLockStorageKey(userId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<BiometricLockConfig>
    // credentialId vacío = bloqueo solo con código de 4 dígitos
    if (typeof parsed.enabled !== 'boolean' || typeof parsed.credentialId !== 'string') {
      return null
    }
    return {
      enabled: parsed.enabled,
      credentialId: parsed.credentialId,
      timeoutMs:
        typeof parsed.timeoutMs === 'number' && Number.isFinite(parsed.timeoutMs)
          ? parsed.timeoutMs
          : BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function writeBiometricLockConfig(
  userId: string,
  config: BiometricLockConfig,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  if (!userId) return
  try {
    const target =
      storage ??
      (typeof window !== 'undefined' && 'localStorage' in window
        ? window.localStorage
        : null)
    if (!target) return
    target.setItem(getBiometricLockStorageKey(userId), JSON.stringify(config))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BIOMETRIC_LOCK_CHANGED_EVENT))
    }
  } catch {
    // Ignorar errores de cuota o almacenamiento privado
  }
}

export function clearBiometricLockConfig(
  userId: string,
  storage?: Pick<Storage, 'removeItem'> | null
): void {
  if (!userId) return
  try {
    const target =
      storage ??
      (typeof window !== 'undefined' && 'localStorage' in window
        ? window.localStorage
        : null)
    if (!target) return
    target.removeItem(getBiometricLockStorageKey(userId))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BIOMETRIC_LOCK_CHANGED_EVENT))
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
}

/**
 * Comprueba si el dispositivo y navegador soportan un autenticador biométrico de plataforma.
 */
export async function isPlatformBiometricSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) {
    return false
  }
  if (
    typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !==
    'function'
  ) {
    return false
  }
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  } catch {
    return false
  }
}

/**
 * Registra una llave de acceso en el mismo tick síncrono del gesto de usuario
 * (sin `await` previos) y devuelve la configuración SIN guardarla, para que
 * quien llama decida cuándo persistirla (activación guiada sin estados a medias).
 */
export async function createDeviceBiometricCredential(
  userId: string,
  userLabel: string
): Promise<BiometricLockConfig> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.create
  ) {
    throw new Error('Tu navegador o dispositivo no soporta biometría WebAuthn.')
  }

  const mustWait = shouldWaitBeforeWebAuthn()
  const signal = prepareWebAuthnAbortSignal()
  const options = buildRegisterCredentialOptions(
    userId,
    userLabel,
    window.location.hostname,
    signal
  )

  let credential: PublicKeyCredential | null
  try {
    if (mustWait) await wait(WEBAUTHN_RETRY_SETTLE_MS)
    credential = (await navigator.credentials.create(options)) as PublicKeyCredential | null
  } finally {
    settleWebAuthnRequest(signal)
  }

  if (!credential?.rawId) {
    throw Object.assign(new Error('No se pudo completar el registro biométrico.'), {
      name: 'NoCredentialError',
    })
  }

  return {
    enabled: true,
    credentialId: bufferToBase64Url(credential.rawId),
    timeoutMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    updatedAt: new Date().toISOString(),
  }
}

/**
 * Registra la llave de acceso y guarda la configuración de inmediato.
 */
export async function registerDeviceBiometric(
  userId: string,
  userLabel: string
): Promise<BiometricLockConfig> {
  const config = await createDeviceBiometricCredential(userId, userLabel)
  writeBiometricLockConfig(userId, config)
  return config
}

/**
 * Solicita verificación biométrica nativa en el mismo tick síncrono del gesto de
 * usuario. Aborta cualquier petición anterior pendiente antes de lanzar la nueva.
 */
export async function verifyDeviceBiometric(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.get
  ) {
    throw new Error('Tu navegador o dispositivo no soporta biometría WebAuthn.')
  }

  const mustWait = shouldWaitBeforeWebAuthn()
  const signal = prepareWebAuthnAbortSignal()
  const options = buildVerifyCredentialOptions(signal, window.location.hostname)
  try {
    if (mustWait) await wait(WEBAUTHN_RETRY_SETTLE_MS)
    const assertion = await navigator.credentials.get(options)
    return Boolean(assertion)
  } finally {
    settleWebAuthnRequest(signal)
  }
}
