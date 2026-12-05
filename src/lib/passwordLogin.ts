/**
 * Acceso con correo y contraseña. Está pensado para las cuentas que crea el administrador en
 * Supabase (por ejemplo, la de los revisores de Google Play): la app no permite crear contraseñas,
 * así que los usuarios normales siguen entrando con código por correo o con Google.
 */
export interface PasswordLoginInput {
  email: string
  password: string
  acceptedTerms: boolean
}

export type PasswordLoginValidation =
  | { ok: true; email: string; password: string }
  | { ok: false; error: string }

export const PASSWORD_LOGIN_TERMS_ERROR =
  'Debes leer y aceptar los Términos y Condiciones de uso para continuar.'

export function validatePasswordLogin(input: PasswordLoginInput): PasswordLoginValidation {
  const email = input.email.trim().toLowerCase()
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Por favor, introduce un correo electrónico válido.' }
  }
  if (!input.password) {
    return { ok: false, error: 'Introduce la contraseña.' }
  }
  if (!input.acceptedTerms) {
    return { ok: false, error: PASSWORD_LOGIN_TERMS_ERROR }
  }
  // La contraseña se envía tal cual (sin recortar espacios): forma parte de la credencial
  return { ok: true, email, password: input.password }
}

export interface PasswordLoginVisibilityInput {
  userAgent: string
  isStandalone: boolean
  /** `document.referrer`: la app de Android (TWA) abre la web con `android-app://<paquete>/`. */
  referrer?: string
  /** `window.location.search` */
  search?: string
}

/** Parámetro para mostrar el acceso con contraseña en la web (p. ej. a los revisores): `?acceso=revisor`. */
export const PASSWORD_LOGIN_QUERY = 'acceso=revisor'

/**
 * El acceso con contraseña solo hace falta para la revisión de Google Play: se muestra en la app
 * instalada en Android (TWA o PWA en Android) y, en la web, solo con `?acceso=revisor`.
 */
export function shouldShowPasswordLogin(input: PasswordLoginVisibilityInput): boolean {
  if ((input.referrer ?? '').startsWith('android-app://')) return true
  if (input.isStandalone && /Android/i.test(input.userAgent)) return true
  const params = new URLSearchParams(input.search ?? '')
  return params.get('acceso') === 'revisor'
}
