import { isTicketChecked } from './ticketCardHelper.ts'
import { getTodayMadridIso } from './cardQuickActions.ts'

/**
 * Resúmenes de las pestañas de la lista principal (Todos · Compartidos · Premiados).
 * Funciones puras: reciben los elementos ya visibles en la lista y las participaciones cargadas.
 */

export interface SummaryListItem {
  ticket: {
    id: string
    status: string
    draw_date: string
    last_checked_at?: string | null
    prize_amount_cents?: number | null
  }
  isOwner: boolean
}

export interface SummaryShareRow {
  ticket_id: string
  user_id: string
  role: string
  status: string
}

const LIVE_SHARE_STATUSES = new Set(['ACEPTADA', 'PENDIENTE'])

/**
 * Un elemento es «compartido» si es una participación que te han dado o si es un décimo tuyo
 * con participaciones de otras personas (aceptadas o pendientes) o invitaciones sin responder.
 */
export function isSharedListItem(
  item: SummaryListItem,
  shares: SummaryShareRow[],
  pendingInviteTicketIds: Set<string>
): boolean {
  if (!item.isOwner) return true
  if (pendingInviteTicketIds.has(item.ticket.id)) return true
  return shares.some(
    (s) =>
      s.ticket_id === item.ticket.id &&
      s.role !== 'PROPIETARIO' &&
      LIVE_SHARE_STATUSES.has(String(s.status).toUpperCase())
  )
}

/** Un sorteo cuenta como celebrado si ya se comprobó o si su fecha es anterior a hoy (hora de Madrid). */
export function isDrawHeld(
  ticket: SummaryListItem['ticket'],
  now: Date = new Date()
): boolean {
  if (isTicketChecked(ticket)) return true
  if (!ticket.draw_date) return false
  return ticket.draw_date < getTodayMadridIso(now)
}

export function percentOf(part: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0
  if (!Number.isFinite(part) || part <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)))
}

export interface DrawsSummary {
  heldCount: number
  totalCount: number
  heldPercent: number
}

/** Pestaña Todos: cuántos de tus décimos y participaciones ya se han sorteado. */
export function buildDrawsSummary(items: SummaryListItem[], now: Date = new Date()): DrawsSummary {
  const totalCount = items.length
  const heldCount = items.filter((item) => isDrawHeld(item.ticket, now)).length
  return { heldCount, totalCount, heldPercent: percentOf(heldCount, totalCount) }
}

/** Eventos del acuerdo que cuentan como «firmado por mí» en una participación (v1.34.0). */
export const PARTICIPATION_SIGNED_EVENT_TYPES = ['PARTICIPATION_SIGNED', 'HANDWRITTEN_PARTICIPATION_SIGNED'] as const

export interface SignedSummary {
  signedCount: number
  totalCount: number
  signedPercent: number
}

/**
 * Décimos firmados por el propietario (certificado digital o firma táctil del depositario):
 * los mismos que muestran el escudo dorado en la tarjeta (v1.41.1).
 */
export function buildCustodianSignedTicketIds(
  certifiedTicketIds: Iterable<string>,
  handwrittenCustodianTicketIds: Iterable<string>
): Set<string> {
  return new Set([...certifiedTicketIds, ...handwrittenCustodianTicketIds])
}

/** Pestaña Participaciones: en cuántas ha firmado el acuerdo el propietario (desde la v1.41.1). */
export function buildSignedSummary(items: SummaryListItem[], signedTicketIds: ReadonlySet<string>): SignedSummary {
  const totalCount = items.length
  const signedCount = items.filter((item) => signedTicketIds.has(item.ticket.id)).length
  return { signedCount, totalCount, signedPercent: percentOf(signedCount, totalCount) }
}

export interface SharedSummary {
  sharedCount: number
  /** Personas distintas (sin contarte a ti) con participación aceptada en tus décimos compartidos. */
  peopleCount: number
  /** Décimos compartidos en los que todas las participaciones e invitaciones ya están aceptadas. */
  acceptedCount: number
  acceptedPercent: number
}

/** Pestaña Compartidos: con cuántas personas juegas y cuántos repartos están ya aceptados por todos. */
export function buildSharedSummary(
  sharedItems: SummaryListItem[],
  shares: SummaryShareRow[],
  pendingInviteTicketIds: Set<string>,
  userId: string
): SharedSummary {
  const people = new Set<string>()
  let acceptedCount = 0

  for (const item of sharedItems) {
    const ticketShares = shares.filter((s) => s.ticket_id === item.ticket.id)
    let allAccepted = !pendingInviteTicketIds.has(item.ticket.id)

    for (const share of ticketShares) {
      const status = String(share.status).toUpperCase()
      if (status === 'PENDIENTE') allAccepted = false
      if (status === 'ACEPTADA' && share.user_id && share.user_id !== userId) {
        people.add(share.user_id)
      }
    }

    if (allAccepted) acceptedCount += 1
  }

  return {
    sharedCount: sharedItems.length,
    peopleCount: people.size,
    acceptedCount,
    acceptedPercent: percentOf(acceptedCount, sharedItems.length),
  }
}
