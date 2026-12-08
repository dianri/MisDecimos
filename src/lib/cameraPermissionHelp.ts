/**
 * v1.39.1: instrucciones para volver a dar permiso de cámara según el dispositivo.
 * Si el permiso se deniega, el navegador ya no vuelve a preguntar: hay que activarlo a mano.
 */
export type CameraHelpPlatform = 'android-app' | 'android-browser' | 'ios' | 'desktop'

export interface CameraPermissionHelp {
  title: string
  intro: string
  steps: string[]
  /** Paso alternativo cuando el primero no aparece (p. ej. la app de Google Play usa los ajustes de Chrome). */
  fallback?: string
}

export function detectCameraHelpPlatform(input: {
  userAgent: string
  isStandalone: boolean
  referrer?: string
  maxTouchPoints?: number
}): CameraHelpPlatform {
  const ua = input.userAgent || ''
  const isIos =
    /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (input.maxTouchPoints ?? 0) > 1)
  if (isIos) return 'ios'
  if (/Android/i.test(ua)) {
    const fromPlayApp = (input.referrer ?? '').startsWith('android-app://')
    return input.isStandalone || fromPlayApp ? 'android-app' : 'android-browser'
  }
  return 'desktop'
}

export function cameraPermissionHelp(platform: CameraHelpPlatform): CameraPermissionHelp {
  const intro = 'Has bloqueado la cámara para Mis Décimos y el móvil ya no vuelve a preguntar. Actívala así:'
  switch (platform) {
    case 'android-app':
      return {
        title: 'Activa la cámara en la app',
        intro,
        steps: [
          'Mantén pulsado el icono de Mis Décimos y toca «Información de la app» (ⓘ).',
          'Entra en «Permisos» → «Cámara» y elige «Permitir solo mientras se usa la app».',
          'Vuelve aquí y pulsa «Reintentar».',
        ],
        fallback:
          'Si no aparece «Cámara», abre Chrome → ⋮ → Ajustes → Configuración de sitios → Cámara, busca misdecimos.es y ponlo en «Permitir».',
      }
    case 'android-browser':
      return {
        title: 'Activa la cámara en Chrome',
        intro,
        steps: [
          'Toca el icono que hay a la izquierda de la dirección (candado o ajustes).',
          'Entra en «Permisos» y activa «Cámara».',
          'Pulsa «Reintentar» (si no funciona, recarga la página).',
        ],
      }
    case 'ios':
      return {
        title: 'Activa la cámara en el iPhone',
        intro,
        steps: [
          'En Safari, toca «aA» a la izquierda de la dirección → «Ajustes del sitio web» → «Cámara» → «Permitir».',
          'Si usas la app añadida a la pantalla de inicio: Ajustes del iPhone → Apps → Safari → Cámara → «Permitir».',
          'Vuelve aquí y pulsa «Reintentar».',
        ],
      }
    default:
      return {
        title: 'Activa la cámara en el navegador',
        intro,
        steps: [
          'Pulsa el icono a la izquierda de la dirección (candado o ajustes).',
          'Pon «Cámara» en «Permitir».',
          'Pulsa «Reintentar» (si no funciona, recarga la página).',
        ],
      }
  }
}

export function currentCameraHelpPlatform(): CameraHelpPlatform {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'desktop'
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  return detectCameraHelpPlatform({
    userAgent: navigator.userAgent,
    isStandalone: Boolean(isStandalone),
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    maxTouchPoints: navigator.maxTouchPoints,
  })
}
