import { useEffect, useRef, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { hasActiveModal } from './useModalBackHandler'
import {
  AUTO_UPDATE_CHECK_INTERVAL_MS,
  AUTO_UPDATE_TOAST_DELAY_MS,
  canSafelyAutoReload,
  formatUpdatingToastMessage,
  isVersionPayload,
  readLastAutoReloadAt,
  requiresAutomaticReload,
  writeLastAutoReloadAt,
} from '../lib/versionUpdateHelper'

function isUserEditingInput(): boolean {
  if (typeof document === 'undefined') return false
  const active = document.activeElement as HTMLElement | null
  if (!active) return false
  const tag = active.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true
  }
  return Boolean(active.isContentEditable)
}

/**
 * Consulta /version.json sin caché HTTP para obtener la versión publicada en el servidor.
 */
export async function fetchRemoteAppVersion(): Promise<string | null> {
  if (typeof fetch === 'undefined') return null
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    if (!isVersionPayload(data)) return null
    return data.version
  } catch {
    return null
  }
}

/**
 * Ejecuta una recarga limpia de la PWA conservando la sesión en localStorage,
 * respetando el guardia anti-bucle de 30s y evitando interrumpir modales o inputs activos.
 */
export function performCleanAppReload(options?: { bypassSafety?: boolean }): boolean {
  if (typeof window === 'undefined') return false

  if (!options?.bypassSafety) {
    const safe = canSafelyAutoReload({
      now: Date.now(),
      lastReloadAt: readLastAutoReloadAt(),
      hasOpenModal: hasActiveModal(),
      isEditingInput: isUserEditingInput(),
    })
    if (!safe) return false
  }

  writeLastAutoReloadAt(Date.now())
  window.location.reload()
  return true
}

/**
 * Hook global montado en App.tsx que mantiene la PWA actualizada automáticamente:
 * 1. Comprueba el Service Worker al arrancar, al volver a primer plano y cada 5 minutos.
 * 2. Recarga limpiamente ante controllerchange con guardia anti-bucle de 30s.
 * 3. Consulta /version.json?t=... (cache: 'no-store') y, si sube Major o Minor,
 *    muestra un toast breve y recarga automáticamente tras 800ms sin cerrar sesión.
 */
export function useAutoAppUpdate(): { updatingMessage: string | null } {
  const [updatingMessage, setUpdatingMessage] = useState<string | null>(null)
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const isCheckingRef = useRef(false)
  const isReloadingRef = useRef(false)
  const reloadTimerRef = useRef<number | null>(null)

  const { updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registrationRef.current = registration
        registration.update().catch((err) => {
          console.error('Error al comprobar actualización de SW:', err)
        })
      }
    },
    onNeedRefresh() {
      updateServiceWorker(true).catch((err) => {
        console.error('Error al auto-actualizar SW:', err)
      })
    },
    onRegisterError(error) {
      console.error('Error al registrar SW:', error)
    },
  })

  // Recarga limpia cuando el nuevo Service Worker toma el control
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

    let handled = false
    const handleControllerChange = () => {
      if (handled || isReloadingRef.current) return
      const reloaded = performCleanAppReload()
      if (reloaded) {
        handled = true
        isReloadingRef.current = true
      }
    }

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)
    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
    }
  }, [])

  // Comprobación periódica de /version.json y registration.update()
  useEffect(() => {
    let cancelled = false

    const runUpdateCheck = async () => {
      if (cancelled || isCheckingRef.current || isReloadingRef.current) return
      if (typeof navigator !== 'undefined' && !navigator.onLine) return

      isCheckingRef.current = true
      try {
        if (registrationRef.current) {
          registrationRef.current.update().catch((err) => {
            console.error('Error al comprobar actualización de SW:', err)
          })
        }

        const remoteVersion = await fetchRemoteAppVersion()
        if (cancelled || !remoteVersion) return

        if (requiresAutomaticReload(__APP_VERSION__, remoteVersion)) {
          const safe = canSafelyAutoReload({
            now: Date.now(),
            lastReloadAt: readLastAutoReloadAt(),
            hasOpenModal: hasActiveModal(),
            isEditingInput: isUserEditingInput(),
          })

          if (safe) {
            isReloadingRef.current = true
            setUpdatingMessage(formatUpdatingToastMessage(remoteVersion))
            reloadTimerRef.current = window.setTimeout(() => {
              writeLastAutoReloadAt(Date.now())
              window.location.reload()
            }, AUTO_UPDATE_TOAST_DELAY_MS)
          }
        }
      } finally {
        isCheckingRef.current = false
      }
    }

    // 1. Al montar la app
    void runUpdateCheck()

    // 2. Al volver a primer plano (visibilitychange -> visible)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void runUpdateCheck()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    // 3. Cada 5 minutos mientras esté abierta
    const intervalId = window.setInterval(() => {
      void runUpdateCheck()
    }, AUTO_UPDATE_CHECK_INTERVAL_MS)

    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.clearInterval(intervalId)
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current)
      }
    }
  }, [])

  return { updatingMessage }
}
