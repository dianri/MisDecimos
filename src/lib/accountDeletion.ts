/**
 * Eliminación de cuenta desde la app (v1.40.0).
 *
 * La decide el servidor (`request_account_deletion`): si la persona no tiene décimos compartidos
 * «vivos» se elimina al momento; si los tiene, se aplaza para proteger a las demás partes y se
 * completa sola cuando el sorteo se celebra y, si hay premio, se reparte.
 */

export const ACCOUNT_DELETION_CONFIRM_WORD = 'ELIMINAR'

export type AccountDeletionBlockReason = 'SORTEO_PENDIENTE' | 'PREMIO_PENDIENTE'

export interface AccountDeletionBlockingTicket {
  ticket_id: string
  number: string
  draw_name: string | null
  draw_date: string | null
  reason: AccountDeletionBlockReason | string
}

export interface AccountDeletionStatus {
  requested_at: string | null
  blocking_tickets: AccountDeletionBlockingTicket[]
}

export type AccountDeletionResult =
  | { status: 'deleted'; deleted_ticket_ids: string[]; kept_tickets: number }
  | { status: 'scheduled'; requested_at: string; blocking_tickets: AccountDeletionBlockingTicket[] }

export function isDeletionConfirmWord(value: string): boolean {
  return value.trim().toUpperCase() === ACCOUNT_DELETION_CONFIRM_WORD
}

export function describeBlockReason(reason: string): string {
  return reason === 'PREMIO_PENDIENTE'
    ? 'tiene premio y falta confirmar el reparto'
    : 'el sorteo aún no se ha celebrado o comprobado'
}

export function describeBlockingTicket(ticket: AccountDeletionBlockingTicket): string {
  const draw = ticket.draw_name ? ` (${ticket.draw_name})` : ''
  return `Décimo ${ticket.number}${draw}: ${describeBlockReason(ticket.reason)}`
}

/** Normaliza la respuesta JSON de las RPC (pueden llegar campos ausentes o nulos). */
export function parseAccountDeletionStatus(raw: unknown): AccountDeletionStatus {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = Array.isArray(obj.blocking_tickets) ? obj.blocking_tickets : []
  return {
    requested_at: typeof obj.requested_at === 'string' ? obj.requested_at : null,
    blocking_tickets: list.filter(
      (t): t is AccountDeletionBlockingTicket => !!t && typeof t === 'object' && typeof (t as AccountDeletionBlockingTicket).ticket_id === 'string',
    ),
  }
}

export function parseAccountDeletionResult(raw: unknown): AccountDeletionResult {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (obj.status === 'deleted') {
    return {
      status: 'deleted',
      deleted_ticket_ids: Array.isArray(obj.deleted_ticket_ids) ? obj.deleted_ticket_ids.map(String) : [],
      kept_tickets: Number(obj.kept_tickets) || 0,
    }
  }
  const status = parseAccountDeletionStatus(obj)
  return { status: 'scheduled', requested_at: status.requested_at ?? new Date().toISOString(), blocking_tickets: status.blocking_tickets }
}

export const ACCOUNT_DELETION_EXPLANATION = [
  'Se borran al momento tu acceso, tu correo, tu teléfono, tu foto, tus décimos no compartidos, tus notas y tus avisos.',
  'En los décimos que compartes se conservan tu nombre, tu participación, las firmas y el acuerdo, para proteger a las demás personas. Se les avisará para que descarguen el PDF del acuerdo.',
  'Si algún décimo compartido aún no se ha sorteado o tiene un premio sin repartir, la eliminación se aplaza y se completa sola cuando termine. Mientras tanto puedes seguir usando la app o cancelar la solicitud.',
] as const

export const ACCOUNT_DELETED_MESSAGE =
  'Tu cuenta se ha eliminado. Si más adelante quieres volver a usar Mis Décimos, tendrás que registrarte de nuevo.'

export function scheduledDeletionMessage(count: number): string {
  return count === 1
    ? 'Tienes 1 décimo compartido pendiente. Hemos avisado a las demás personas y tu cuenta se eliminará automáticamente cuando termine.'
    : `Tienes ${count} décimos compartidos pendientes. Hemos avisado a las demás personas y tu cuenta se eliminará automáticamente cuando terminen.`
}
