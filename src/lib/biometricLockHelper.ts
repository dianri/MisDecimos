export const BIOMETRIC_LOCK_STORAGE_PREFIX = 'misdecimos_biometric_lock_'
export const BIOMETRIC_LOCK_DEFAULT_GRACE_MS = 60_000
export const BIOMETRIC_WEBAUTHN_TIMEOUT_MS = 60_000
export const BIOMETRIC_LOCK_CHANGED_EVENT = 'misdecimos:biometric-lock-changed'

export interface BiometricLockConfig {
  enabled: boolean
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

export function getBiometricLockStorageKey(userId: string): string {
  return `${BIOMETRIC_LOCK_STORAGE_PREFIX}${userId}`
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
    if (
      typeof parsed.enabled !== 'boolean' ||
      typeof parsed.credentialId !== 'string' ||
      !parsed.credentialId
    ) {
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
 * Registra una credencial WebAuthn local vinculada al autenticador de plataforma
 * (huella, Face ID o desbloqueo biométrico del dispositivo) y guarda el credentialId.
 */
export async function registerDeviceBiometric(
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

  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)

  const userBytes = new TextEncoder().encode(userId)
  const label = userLabel.trim() || 'Usuario Mis Décimos'

  const credential = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: 'Mis Décimos',
        id: window.location.hostname,
      },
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
        residentKey: 'preferred',
      },
      timeout: BIOMETRIC_WEBAUTHN_TIMEOUT_MS,
    },
  })) as PublicKeyCredential | null

  if (!credential?.rawId) {
    throw new Error('No se pudo completar el registro biométrico.')
  }

  const config: BiometricLockConfig = {
    enabled: true,
    credentialId: bufferToBase64Url(credential.rawId),
    timeoutMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
    updatedAt: new Date().toISOString(),
  }

  writeBiometricLockConfig(userId, config)
  return config
}

/**
 * Solicita verificación biométrica nativa mediante navigator.credentials.get.
 */
export async function verifyDeviceBiometric(credentialId: string): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.get
  ) {
    throw new Error('Tu navegador o dispositivo no soporta biometría WebAuthn.')
  }

  const challenge = new Uint8Array(32)
  crypto.getRandomValues(challenge)

  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      allowCredentials: [
        {
          id: base64UrlToBuffer(credentialId),
          type: 'public-key',
          transports: ['internal'],
        },
      ],
      userVerification: 'required',
      timeout: BIOMETRIC_WEBAUTHN_TIMEOUT_MS,
    },
  })

  return Boolean(assertion)
}
