import type { CheckPrizeResult } from '../services/prizeService'
import type { OwnershipShareRow } from './ticketMetrics'

export interface ShareNavigationTarget {
  ticketId: string
  state: {
    fromTab: 'decimos' | 'participaciones' | 'archivados'
    openCreateShare?: boolean
    selectShareToShare?: boolean
  }
}

/**
 * Determina si un décimo tiene participaciones de terceros creadas,
 * excluyendo estrictamente la cuota del propietario (role !== 'PROPIETARIO')
 * y las participaciones renunciadas (status !== 'RENUNCIADA').
 */
export function hasThirdPartyParticipations(params: {
  ticketId: string
  shares: Pick<OwnershipShareRow, 'ticket_id' | 'role' | 'status'>[]
  pendingInviteTicketIds?: Set<string>
}): boolean {
  const { ticketId, shares, pendingInviteTicketIds } = params
  const coOwnerShares = shares.filter(
    (s) => s.ticket_id === ticketId && s.role !== 'PROPIETARIO' && s.status !== 'RENUNCIADA'
  )
  return coOwnerShares.length > 0 || Boolean(pendingInviteTicketIds?.has(ticketId))
}

/**
 * Resuelve el destino de navegación al pulsar el botón rápido "Compartir" en una tarjeta de décimo.
 * - Si el décimo NO tiene participaciones ni invitaciones pendientes, navega al detalle con
 *   openCreateShare: true para abrir directamente el formulario de nueva participación.
 * - Si YA tiene participaciones o invitaciones, navega al detalle normal para elegir cuál compartir.
 */
export function resolveShareButtonNavigation(params: {
  ticketId: string
  hasParticipations: boolean
  /** v1.41.2: invitaciones pendientes (las únicas con enlace o código que enviar). Por defecto, true. */
  hasPendingInvites?: boolean
  fromTab: 'decimos' | 'participaciones' | 'archivados'
}): ShareNavigationTarget {
  const { ticketId, hasParticipations, hasPendingInvites = true, fromTab } = params

  if (!hasParticipations) {
    return {
      ticketId,
      state: {
        fromTab,
        openCreateShare: true,
      },
    }
  }

  // Todas aceptadas: no queda nada que compartir, abre el reparto sin aviso
  if (!hasPendingInvites) {
    return { ticketId, state: { fromTab } }
  }

  return {
    ticketId,
    state: {
      fromTab,
      selectShareToShare: true,
    },
  }
}

export const SELECT_SHARE_TOAST_TITLE = 'Selecciona una participación para compartir'
export const SELECT_SHARE_TOAST_SUBTITLE =
  'Pulsa una invitación pendiente para ver su enlace o código.'

/**
 * Extrae el flag selectShareToShare del estado de navegación del historial.
 */
export function hasSelectShareToShareFlag(historyState: unknown): boolean {
  if (!historyState || typeof historyState !== 'object') return false
  return Boolean((historyState as { selectShareToShare?: boolean }).selectShareToShare)
}

/**
 * Evalúa si debe dispararse el toast de selección de participación al cargar el detalle
 * y devuelve el estado de historial limpio sin `selectShareToShare`.
 */
export function consumeSelectShareToast(params: {
  historyState: unknown
  isTicketLoaded: boolean
  alreadyTriggered: boolean
}): { shouldTrigger: boolean; cleanedState: Record<string, unknown> | null } {
  const { historyState, isTicketLoaded, alreadyTriggered } = params
  if (!isTicketLoaded || alreadyTriggered || !hasSelectShareToShareFlag(historyState)) {
    return { shouldTrigger: false, cleanedState: null }
  }
  const nextState =
    historyState && typeof historyState === 'object'
      ? { ...(historyState as Record<string, unknown>) }
      : {}
  delete nextState.selectShareToShare
  return { shouldTrigger: true, cleanedState: nextState }
}

/**
 * Formatea una fecha ISO YYYY-MM-DD al formato español DD/MM/AAAA.
 */
export function formatDrawDateEs(drawDate: string): string {
  const parts = drawDate.split('-')
  if (parts.length !== 3) return drawDate
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

/**
 * Obtiene la fecha actual en formato YYYY-MM-DD en zona horaria Europe/Madrid.
 */
export function getTodayMadridIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)
    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value
    if (year && month && day) {
      return `${year}-${month}-${day}`
    }
  } catch {
    // Fallback a fecha local ISO
  }
  return now.toISOString().slice(0, 10)
}

/**
 * Evalúa si un décimo puede comprobarse ahora desde la acción rápida de la tarjeta.
 * Si drawDate > hoy (Europe/Madrid), devuelve canCheck: false con mensaje informativo.
 */
export function evaluateQuickPrizeCheckPrecondition(
  drawDate: string,
  now: Date = new Date()
): { canCheck: boolean; shortDate: string; message?: string } {
  const shortDate = formatDrawDateEs(drawDate)
  const todayIso = getTodayMadridIso(now)

  if (drawDate > todayIso) {
    return {
      canCheck: false,
      shortDate,
      message: `El sorteo del ${shortDate} aún no se ha celebrado.`,
    }
  }

  return {
    canCheck: true,
    shortDate,
  }
}

/**
 * Genera el mensaje de feedback tras ejecutar la comprobación oficial desde la tarjeta.
 */
export function formatQuickPrizeCheckToast(
  res: CheckPrizeResult,
  shortDate: string
): { type: 'success' | 'warning'; text: string } {
  if (res.ok === false && res.code === 'SOURCES_UNAVAILABLE') {
    return {
      type: 'warning',
      text: 'No hemos podido obtener los resultados. Abre el décimo para comprobarlo en RTVE o El Mundo.',
    }
  }

  if (res.ok === false) {
    return {
      type: 'warning',
      text:
        res.message ||
        `No hay resultados oficiales disponibles para el sorteo del ${shortDate}.`,
    }
  }

  if (res.prizeAmountCents > 0) {
    const categoryText = res.prizeCategory ? ` · ${res.prizeCategory}` : ''
    return {
      type: 'success',
      text: `¡Premiado!${categoryText} (${res.formattedPrize})`,
    }
  }

  return {
    type: 'success',
    text: `Comprobado · Sin premio en el sorteo oficial del ${shortDate}`,
  }
}

/**
 * Determina si debe mostrarse el botón «Repartir mi X %» en la ficha de propiedad.
 * v1.35.0: el décimo se reparte una sola vez. El botón se oculta mientras haya
 * participaciones (aceptadas o pendientes) y cuando el décimo ya se ha comprobado;
 * vuelve a aparecer si se eliminan todas las participaciones.
 */
export function shouldShowCreateParticipationButton(params: {
  isOwner: boolean
  ticketStatus: string
  availablePercentage: number
  /** Participaciones aceptadas con porcentaje + invitaciones pendientes. */
  participationsCount?: number
  /** El décimo ya se ha comprobado (premiado o no): no se puede compartir. */
  sharingClosed?: boolean
}): boolean {
  return (
    params.isOwner &&
    params.ticketStatus !== 'LIQUIDADO' &&
    params.availablePercentage > 0 &&
    (params.participationsCount ?? 0) === 0 &&
    !params.sharingClosed
  )
}

/**
 * v1.38.0: el propietario puede editar los datos del décimo (deslizando a la izquierda: Editar
 * bajo Eliminar) mientras nadie haya aceptado una participación, no esté firmado y no se haya
 * comprobado. El servidor (`update_ticket_details`) repite todas estas comprobaciones.
 */
export function canEditTicketFromList(params: {
  ticketId: string
  isOwner: boolean
  status: string | null | undefined
  lastCheckedAt?: string | null
  shares: Pick<OwnershipShareRow, 'ticket_id' | 'role' | 'status' | 'percentage'>[]
  isSigned: boolean
}): boolean {
  if (!params.isOwner || params.isSigned) return false
  if (params.status !== 'PENDIENTE' || params.lastCheckedAt) return false
  return !params.shares.some(
    (s) =>
      s.ticket_id === params.ticketId &&
      s.role === 'PARTICIPANTE' &&
      s.status === 'ACEPTADA' &&
      Number(s.percentage) > 0
  )
}
