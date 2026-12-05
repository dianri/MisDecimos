/**
 * Inicio de sesión con Google (Supabase Auth, flujo implícito).
 *
 * - Se vuelve a la MISMA ruta desde la que se pulsó el botón, para no perder un enlace de
 *   invitación (/invite/<token>) abierto sin sesión.
 * - Si Google o Supabase devuelven un error, llega en la URL (query o fragmento) como
 *   `error`, `error_code` y `error_description`; se traduce a un mensaje en español y se
 *   limpia de la barra de direcciones.
 * - En la app instalada en iPhone (iOS standalone) el botón se oculta: el acceso con Google
 *   se abre en Safari y la sesión se quedaría allí, no en la app.
 */

const OAUTH_URL_PARAMS = ['error', 'error_code', 'error_description', 'code', 'state'] as const

export interface LocationLike {
  origin: string
  pathname: string
  search?: string
  hash?: string
}

/** URL de retorno tras Google: misma ruta (y parámetros propios), sin restos de OAuth. */
export function buildOAuthRedirectTo(location: LocationLike): string {
  const params = new URLSearchParams(location.search || '')
  for (const key of OAUTH_URL_PARAMS) params.delete(key)
  const query = params.toString()
  const path = location.pathname && location.pathname.startsWith('/') ? location.pathname : '/'
  return `${location.origin}${path}${query ? `?${query}` : ''}`
}

function readParams(location: LocationLike): URLSearchParams {
  const merged = new URLSearchParams(location.search || '')
  const hash = (location.hash || '').replace(/^#/, '')
  if (hash) {
    for (const [key, value] of new URLSearchParams(hash)) {
      if (!merged.has(key)) merged.set(key, value)
    }
  }
  return merged
}

/** Mensaje en español si la vuelta de Google trae un error; null si no hay error. */
export function parseOAuthReturnError(location: LocationLike): string | null {
  const params = readParams(location)
  const error = params.get('error')
  const code = params.get('error_code')
  const description = (params.get('error_description') || '').toLowerCase()
  if (!error && !code && !description) return null

  // El enlace del correo caducado o ya usado también llega como «access_denied»: va primero
  if (code === 'otp_expired' || description.includes('expired') || description.includes('invalid')) {
    return 'El enlace del correo ya se ha usado o ha caducado. Pide un código nuevo y escríbelo en la app.'
  }
  if (error === 'access_denied' || description.includes('denied') || description.includes('cancel')) {
    return 'Has cancelado el acceso con Google. Puedes volver a intentarlo o entrar con el código por correo.'
  }
  if (description.includes('provider is not enabled') || description.includes('unsupported provider')) {
    return 'El acceso con Google no está disponible en este momento. Entra con el código por correo.'
  }
  return 'No se ha podido iniciar sesión con Google. Inténtalo de nuevo o entra con el código por correo.'
}

/** URL sin los parámetros de error de OAuth (para history.replaceState). */
export function stripOAuthErrorParams(location: LocationLike): string {
  const params = new URLSearchParams(location.search || '')
  for (const key of OAUTH_URL_PARAMS) params.delete(key)
  const query = params.toString()
  const hashParams = new URLSearchParams((location.hash || '').replace(/^#/, ''))
  const hashHasOAuthError = hashParams.has('error') || hashParams.has('error_description')
  const hash = hashHasOAuthError ? '' : location.hash || ''
  return `${location.pathname}${query ? `?${query}` : ''}${hash}`
}

export interface PlatformInfo {
  userAgent: string
  maxTouchPoints?: number
  /** navigator.standalone (iOS) o display-mode: standalone */
  isStandalone: boolean
}

export function isIosDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true
  // iPadOS se identifica como Mac de escritorio, pero con pantalla táctil
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1
}

/** El botón de Google se oculta solo en la app instalada en iPhone/iPad. */
export function shouldShowGoogleSignIn(platform: PlatformInfo): boolean {
  return !(platform.isStandalone && isIosDevice(platform.userAgent, platform.maxTouchPoints))
}

const PROVIDER_LABELS: Record<string, string> = {
  email: 'Código por correo',
  google: 'Google',
}

/**
 * Métodos de acceso vinculados a la cuenta (identidades de Supabase Auth), para mostrarlos
 * en Perfil. Supabase vincula automáticamente Google a una cuenta existente con el mismo
 * correo verificado: en ese caso aparecen ambos.
 */
export function describeSignInMethods(
  identities: Array<{ provider?: string | null }> | null | undefined,
  fallbackProvider?: string | null
): string[] {
  const providers = (identities ?? []).map((i) => String(i?.provider ?? '').toLowerCase()).filter(Boolean)
  if (providers.length === 0 && fallbackProvider) providers.push(String(fallbackProvider).toLowerCase())
  const labels = providers.map((p) => PROVIDER_LABELS[p] ?? p.charAt(0).toUpperCase() + p.slice(1))
  return Array.from(new Set(labels))
}
