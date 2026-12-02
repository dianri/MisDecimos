export const MAX_TICKET_NOTES_LENGTH = 2000

/**
 * Normaliza las notas privadas de un décimo:
 * - Convierte CRLF/CR a LF (\n)
 * - Elimina caracteres de control peligrosos preservando \n
 * - Recorta espacios al inicio/final
 * - Limita a 2000 caracteres
 * - Devuelve null si queda vacío
 */
export function normalizeTicketNotes(raw: string): string | null {
  if (!raw) return null

  const withoutDangerousControlChars = raw
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- se eliminan a propósito los caracteres de control
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')

  const trimmed = withoutDangerousControlChars.trim()
  if (!trimmed) return null

  const bounded = trimmed.slice(0, MAX_TICKET_NOTES_LENGTH).trim()
  return bounded.length > 0 ? bounded : null
}

/**
 * Determina si el usuario autenticado puede ver y editar sus notas privadas
 * sobre un décimo al que tiene acceso.
 */
export function canEditPrivateTicketNotes(isAuthenticated: boolean): boolean {
  return Boolean(isAuthenticated)
}

/**
 * Devuelve un texto guía contextualizado según si el usuario es propietario
 * o partícipe del décimo.
 */
export function getPrivateNotesPlaceholder(isOwner: boolean): string {
  return isOwner
    ? 'Ej.: Lo tengo guardado en el cajón del escritorio...'
    : 'Ej.: Esta participación me la ha dado mi madre...'
}
