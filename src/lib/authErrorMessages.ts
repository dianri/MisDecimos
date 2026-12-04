/**
 * Traduce al español los errores de Supabase Auth (siempre llegan en inglés) que puede ver el
 * usuario al pedir o verificar el código de acceso. Los mensajes no reconocidos se sustituyen
 * por el texto genérico de la pantalla, nunca se muestran en inglés.
 */
interface AuthErrorLike {
  message?: string
  code?: string
  status?: number
}

export function translateAuthError(err: unknown, fallback: string): string {
  const e = (err && typeof err === 'object' ? err : {}) as AuthErrorLike
  const message = String(e.message ?? (typeof err === 'string' ? err : '')).trim()
  const code = String(e.code ?? '')
  const lower = message.toLowerCase()

  const waitMatch = lower.match(/only request this after (\d+) seconds?/)
  if (waitMatch) {
    const seconds = Number(waitMatch[1])
    return `Por seguridad, espera ${seconds} ${seconds === 1 ? 'segundo' : 'segundos'} antes de pedir otro código.`
  }
  if (code === 'over_email_send_rate_limit' || lower.includes('email rate limit') || lower.includes('rate limit')) {
    return 'Se han enviado demasiados códigos. Espera unos minutos y vuelve a intentarlo.'
  }
  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return 'Correo o contraseña incorrectos.'
  }
  if (code === 'otp_expired' || lower.includes('token has expired') || lower.includes('expired or is invalid')) {
    return 'Código incorrecto o caducado. Usa el código del último correo o pide uno nuevo.'
  }
  if (code === 'signup_disabled' || lower.includes('signups not allowed')) {
    return 'No se pueden crear cuentas nuevas en este momento.'
  }
  if (code === 'email_address_invalid' || lower.includes('invalid format') || (lower.includes('email address') && lower.includes('invalid'))) {
    return 'El correo electrónico no es válido. Revísalo e inténtalo de nuevo.'
  }
  if (lower.includes('failed to fetch') || lower.includes('load failed') || lower.includes('network')) {
    return 'No hay conexión. Comprueba tu conexión a internet e inténtalo de nuevo.'
  }
  return fallback
}
