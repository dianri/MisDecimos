/**
 * Recuerda la posición de scroll de «Mi Perfil» al salir a una opción (subpantalla,
 * Historial o Ayuda) para volver exactamente al mismo punto (v1.34.0).
 */
export const PROFILE_SCROLL_STORAGE_KEY = 'misdecimos_profile_scroll'

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function saveProfileScroll(scrollY: number, storage: StorageLike | null = defaultStorage()): void {
  if (!storage || !Number.isFinite(scrollY)) return
  try {
    storage.setItem(PROFILE_SCROLL_STORAGE_KEY, String(Math.max(0, Math.round(scrollY))))
  } catch {
    /* almacenamiento no disponible */
  }
}

/** Devuelve la posición guardada (y la borra) o null si no hay ninguna válida. */
export function takeProfileScroll(storage: StorageLike | null = defaultStorage()): number | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(PROFILE_SCROLL_STORAGE_KEY)
    storage.removeItem(PROFILE_SCROLL_STORAGE_KEY)
    if (raw === null) return null
    const value = Number(raw)
    return Number.isFinite(value) && value >= 0 ? value : null
  } catch {
    return null
  }
}

/** Restaura el scroll cuando el contenido ya está pintado (dos frames). */
export function restoreScrollSoon(top: number): void {
  if (typeof window === 'undefined') return
  const apply = () => window.scrollTo({ top })
  window.requestAnimationFrame(() => window.requestAnimationFrame(apply))
}
