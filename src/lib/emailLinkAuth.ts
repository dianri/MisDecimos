/**
 * Enlace de acceso del correo (v1.30.1).
 *
 * El enlace del correo apunta a nuestro dominio (`/entrar?token_hash=…&type=email`) en lugar de a
 * Supabase. Así Android lo abre directamente en la app instalada (App Links) y es la propia app la
 * que valida el acceso con `verifyOtp`, de modo que la sesión queda en la app y no en el navegador
 * que abrió el correo.
 */
export interface LocationLike {
  pathname: string
  search: string
  hash: string
}

export type EmailLinkOtpType = 'email' | 'magiclink' | 'signup' | 'invite' | 'email_change'

const ALLOWED_TYPES = new Set<EmailLinkOtpType>(['email', 'magiclink', 'signup', 'invite', 'email_change'])

export const EMAIL_LINK_PATHS = ['/entrar', '/auth/confirm']

export const LOGIN_ERROR_STORAGE_KEY = 'misdecimos_login_error'

export const EMAIL_LINK_USED_MESSAGE =
  'El enlace del correo ya se ha usado o ha caducado. Pide un código nuevo y escríbelo en la app.'

export function isEmailLinkPath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/'
  return EMAIL_LINK_PATHS.includes(clean)
}

/** Datos del enlace del correo, o `null` si la URL no es un enlace de acceso válido. */
export function parseEmailLinkParams(
  location: LocationLike
): { tokenHash: string; type: EmailLinkOtpType } | null {
  const params = new URLSearchParams(location.search || '')
  const tokenHash = (params.get('token_hash') || '').trim()
  const type = (params.get('type') || 'email').trim() as EmailLinkOtpType
  if (!tokenHash || !/^[A-Za-z0-9_-]{8,200}$/.test(tokenHash)) return null
  if (!ALLOWED_TYPES.has(type)) return null
  return { tokenHash, type }
}

/** URL sin los datos del enlace: `/entrar` vuelve a la portada; en otra ruta se conserva la ruta. */
export function stripEmailLinkParams(location: LocationLike): string {
  const params = new URLSearchParams(location.search || '')
  params.delete('token_hash')
  params.delete('type')
  const query = params.toString()
  const path = isEmailLinkPath(location.pathname) ? '/' : location.pathname
  return `${path}${query ? `?${query}` : ''}`
}

/**
 * Sesión en el fragmento (`#access_token=…&refresh_token=…`) del enlace antiguo de Supabase.
 * Si la app ya estaba abierta, Android puede reutilizar la misma página y solo cambia el
 * fragmento, sin recargar: el cliente de Supabase no lo detecta y hay que leerlo a mano.
 */
export function parseHashSession(hash: string): { access_token: string; refresh_token: string } | null {
  const params = new URLSearchParams((hash || '').replace(/^#/, ''))
  const access_token = params.get('access_token')
  const refresh_token = params.get('refresh_token')
  if (!access_token || !refresh_token) return null
  return { access_token, refresh_token }
}
