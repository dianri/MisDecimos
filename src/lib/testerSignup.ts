import { sanitizeText } from './sanitize.ts'

/** Identificador del paquete Android publicado en Google Play. */
export const ANDROID_PACKAGE_ID = 'es.misdecimos.app'

/** Enlace para unirse a la prueba cerrada de Google Play («Become a tester»). */
export const PLAY_TESTING_URL = `https://play.google.com/apps/testing/${ANDROID_PACKAGE_ID}`

/** Ficha de la app en Google Play (solo instala tras unirse a la prueba). */
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_ID}`

/** Días que Google exige mantener la app instalada durante la prueba cerrada. */
export const TESTING_REQUIRED_DAYS = 14

export const TESTER_NAME_MAX_LENGTH = 60
export const TESTER_EMAIL_MAX_LENGTH = 254

/** Ruta pública de la página «Hazte tester». */
export const TESTER_PAGE_PATH = '/testers'

export function isTesterPagePath(pathname: string | null | undefined): boolean {
  const clean = String(pathname ?? '').toLowerCase().replace(/\/+$/, '') || '/'
  return clean === '/testers' || clean === '/tester' || clean === '/probar'
}

export interface TesterSignupInput {
  email: string
  name?: string
  hasAndroid: boolean
  acceptedPrivacy: boolean
}

export type TesterSignupValidation =
  | { ok: true; email: string; name: string }
  | { ok: false; error: string }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/** Valida y normaliza la solicitud de tester (la Edge Function repite la misma validación). */
export function validateTesterSignup(input: TesterSignupInput): TesterSignupValidation {
  const email = String(input.email ?? '').trim().toLowerCase()
  if (!email) return { ok: false, error: 'Escribe tu correo de Google.' }
  if (email.length > TESTER_EMAIL_MAX_LENGTH || !EMAIL_RE.test(email)) {
    return { ok: false, error: 'El correo no parece válido.' }
  }
  if (!input.hasAndroid) {
    return { ok: false, error: 'La prueba de Google Play solo funciona en móviles Android.' }
  }
  if (!input.acceptedPrivacy) {
    return { ok: false, error: 'Debes aceptar la Política de Privacidad para apuntarte.' }
  }
  const name = sanitizeText(input.name, TESTER_NAME_MAX_LENGTH)
  return { ok: true, email, name }
}

/** Indica si el correo es de Gmail (el más habitual para Google Play); otros dominios se aceptan con aviso. */
export function isGmailAddress(email: string): boolean {
  return /@(gmail|googlemail)\.com$/i.test(String(email ?? '').trim())
}
