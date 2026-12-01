export interface SemVer {
  major: number
  minor: number
  patch: number
}

export interface VersionPayload {
  version: string
  builtAt?: string
}

export interface AutoReloadSafetyOptions {
  now?: number
  lastReloadAt?: number | null
  cooldownMs?: number
  hasOpenModal?: boolean
  isEditingInput?: boolean
}

export const AUTO_UPDATE_COOLDOWN_MS = 30_000
export const AUTO_UPDATE_RELOAD_GUARD_KEY = 'misdecimos_auto_update_last_reload'
export const AUTO_UPDATE_CHECK_INTERVAL_MS = 5 * 60 * 1000
export const AUTO_UPDATE_TOAST_DELAY_MS = 800

/**
 * Parsea una cadena SemVer (p. ej. "1.10.2" o "v1.11.0-rc.1") en { major, minor, patch }.
 * Devuelve null si el formato no es válido.
 */
export function parseSemVer(version: string): SemVer | null {
  if (typeof version !== 'string') return null
  const trimmed = version.trim().replace(/^v/i, '')
  if (!trimmed) return null

  const core = trimmed.split(/[-+]/)[0]
  const parts = core.split('.')
  if (parts.length !== 3) return null

  const nums = parts.map((p) => {
    if (!/^\d+$/.test(p)) return NaN
    return Number(p)
  })

  if (nums.some((n) => !Number.isInteger(n) || n < 0)) {
    return null
  }

  return {
    major: nums[0],
    minor: nums[1],
    patch: nums[2],
  }
}

/**
 * Devuelve true si remote es estrictamente mayor que current en Major, Minor o Patch.
 */
export function hasAnyNewerVersion(current: string, remote: string): boolean {
  const cur = parseSemVer(current)
  const rem = parseSemVer(remote)
  if (!cur || !rem) return false

  if (rem.major !== cur.major) return rem.major > cur.major
  if (rem.minor !== cur.minor) return rem.minor > cur.minor
  return rem.patch > cur.patch
}

/**
 * Devuelve true cuando la versión remota incrementa Major o Minor respecto a la actual
 * (p. ej. 1.10.x -> 1.11.0 o 1.x.x -> 2.0.0), requiriendo recarga automática de la PWA.
 */
export function requiresAutomaticReload(current: string, remote: string): boolean {
  const cur = parseSemVer(current)
  const rem = parseSemVer(remote)
  if (!cur || !rem) return false

  if (rem.major > cur.major) return true
  if (rem.major === cur.major && rem.minor > cur.minor) return true
  return false
}

/**
 * Evalúa si es seguro recargar la aplicación automáticamente sin interrumpir
 * al usuario ni provocar bucles de recarga.
 */
export function canSafelyAutoReload(options: AutoReloadSafetyOptions = {}): boolean {
  if (options.hasOpenModal) return false
  if (options.isEditingInput) return false

  if (options.lastReloadAt != null && Number.isFinite(options.lastReloadAt)) {
    const now = options.now ?? Date.now()
    const cooldownMs = options.cooldownMs ?? AUTO_UPDATE_COOLDOWN_MS
    if (now - options.lastReloadAt < cooldownMs) {
      return false
    }
  }

  return true
}

/**
 * Valida la respuesta JSON de /version.json.
 */
export function isVersionPayload(data: unknown): data is VersionPayload {
  if (!data || typeof data !== 'object') return false
  const record = data as Record<string, unknown>
  return typeof record.version === 'string' && parseSemVer(record.version) !== null
}

/**
 * Construye el mensaje breve de toast previo a la recarga automática.
 */
export function formatUpdatingToastMessage(version: string): string {
  return `Actualizando Mis Décimos a la versión ${version}...`
}

export function readLastAutoReloadAt(
  storage?: Pick<Storage, 'getItem'> | null
): number | null {
  try {
    const target =
      storage ??
      (typeof window !== 'undefined' && 'sessionStorage' in window
        ? window.sessionStorage
        : null)
    if (!target) return null
    const raw = target.getItem(AUTO_UPDATE_RELOAD_GUARD_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

export function writeLastAutoReloadAt(
  timestamp: number = Date.now(),
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const target =
      storage ??
      (typeof window !== 'undefined' && 'sessionStorage' in window
        ? window.sessionStorage
        : null)
    if (!target) return
    target.setItem(AUTO_UPDATE_RELOAD_GUARD_KEY, String(timestamp))
  } catch {
    // Ignorar errores de almacenamiento (modo privado o cuota)
  }
}
