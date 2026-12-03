/**
 * Aviso breve que se muestra en el listado tras añadir un décimo
 * (sustituye al antiguo diálogo intermedio «Décimo añadido»).
 */
export const TICKET_CREATED_TOAST_MS = 3000

export function buildTicketCreatedToast(ticketNumber?: string | null): string {
  const num = String(ticketNumber ?? '').trim()
  return num ? `Décimo ${num} añadido` : 'Décimo añadido'
}
