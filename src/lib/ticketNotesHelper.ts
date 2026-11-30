export const MAX_TICKET_NOTES_LENGTH = 2000

/**
 * Normaliza las notas de un décimo:
 * - Convierte CRLF/CR a LF (\n)
 * - Elimina caracteres de control peligrosos preservando \n
 * - Recorta espacios al inicio/final
 * - Limita a 2000 caracteres
 * - Devuelve null si queda vacío
 */
export function normalizeTicketNotes(raw: string): string | null {
  if (!raw) return null

  // eslint-disable-next-line no-control-regex
  const withoutDangerousControlChars = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')

  const trimmed = withoutDangerousControlChars.trim()
  if (!trimmed) return null

  const bounded = trimmed.slice(0, MAX_TICKET_NOTES_LENGTH).trim()
  return bounded.length > 0 ? bounded : null
}

/**
 * Determina si la tarjeta de Notas debe mostrarse:
 * - Siempre visible para el propietario (isOwner === true)
 * - Visible para partícipes solo si existe texto no vacío
 */
export function canViewTicketNotes(
  isOwner: boolean,
  notes: string | null | undefined
): boolean {
  if (isOwner) return true
  return Boolean(notes && notes.trim().length > 0)
}
