import { userShareCents } from './shareAmountAllocation.ts'
export type HomeTicketFilter = 'todos' | 'premiados' | 'sin_premio'

export type PrizeAmountTier = 'short' | 'medium' | 'large'

export interface PrizeBannerTypography {
  tier: PrizeAmountTier
  isStacked: boolean
  prefixClass: string
  amountClass: string
}

/**
 * Calcula las clases tipográficas y de disposición del importe de premio en tarjetas
 * para evitar solapamientos horizontales con el badge PREMIADO/COBRADO en móviles (360px).
 */
export function resolvePrizeBannerTypography(userPrizeCents: number): PrizeBannerTypography {
  const safeCents = Math.max(0, Math.round(userPrizeCents))
  if (safeCents >= 1_000_000) {
    // >= 10.000,00 € (ej. 40.000,00 €, 125.000,00 €, 400.000,00 €)
    return {
      tier: 'large',
      isStacked: true,
      prefixClass: 'text-xs font-medium opacity-90 leading-tight',
      amountClass: 'text-base sm:text-lg font-extrabold tabular-nums leading-tight',
    }
  }
  if (safeCents >= 10_000) {
    // 100,00 € a 9.999,99 € (ej. 1.000,00 €)
    return {
      tier: 'medium',
      isStacked: false,
      prefixClass: '',
      amountClass: 'text-sm sm:text-base font-bold tabular-nums leading-tight',
    }
  }
  // < 100,00 € (ej. 6,67 €)
  return {
    tier: 'short',
    isStacked: false,
    prefixClass: '',
    amountClass: 'text-base sm:text-lg font-bold tabular-nums leading-tight',
  }
}

export interface TicketCardPresentation {
  isPrized: boolean
  isCheckedWithoutPrize: boolean
  isShared: boolean
  isCollected: boolean
  totalPrizeFormatted: string
  userPrizeFormatted: string
  isUserActive: boolean
  statusBadgeLabel: string
  statusBadgeClasses: string
  containerClasses: string
}

const currencyFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
})

/**
 * Resuelve la lógica de presentación visual de las tarjetas de billetes en el listado,
 * siguiendo el sistema "Titanio, Oro Cava y Verde Granito" (estilo minimalista Apple).
 * - Si está premiado (prizeAmountCents > 0): superficie champán luminosa con borde Oro Cava (#C5A880).
 * - Si está comprobado sin premio: muestra píldora [✓ Comprobado] en Verde Granito (#3A5245).
 */
export function resolveTicketCardPresentation(params: {
  prizeAmountCents: number
  status: string
  userPercentage: number
  isOwner?: boolean
  /** Solo depositario: porcentajes del resto de participaciones e invitaciones. */
  otherPercentages?: number[]
  hasParticipations?: boolean
  isCollected?: boolean
  isArchived?: boolean
  isRenounced?: boolean
  lastCheckedAt?: string | null
}): TicketCardPresentation {
  const isPrized = params.prizeAmountCents > 0
  const isUserActive = !params.isRenounced && params.userPercentage > 0
  const isCheckedWithoutPrize =
    !isPrized && (params.status === 'VALIDADO' || Boolean(params.lastCheckedAt))
  const isShared =
    params.isOwner === false || params.userPercentage < 100 || Boolean(params.hasParticipations)
  const isCollected = Boolean(params.isCollected) || params.status === 'LIQUIDADO'

  const totalPrizeFormatted = `${currencyFormatter.format(params.prizeAmountCents / 100)}\u00A0€`

  const userPrizeCents = userShareCents({
    totalCents: params.prizeAmountCents,
    percentage: params.userPercentage,
    isOwner: params.isOwner !== false,
    otherPercentages: params.otherPercentages,
  })
  const userPrizeFormatted = `${currencyFormatter.format(userPrizeCents / 100)}\u00A0€`

  let statusBadgeLabel = params.status
  let statusBadgeClasses = ''

  if (isPrized) {
    statusBadgeLabel = params.status === 'LIQUIDADO' ? 'LIQUIDADO' : '¡PREMIADO!'
    statusBadgeClasses = 'bg-[#3A5245] text-[#FFFFFF] border border-[#3A5245]'
  } else if (isCheckedWithoutPrize) {
    statusBadgeLabel = '✓ Comprobado'
    statusBadgeClasses =
      'bg-[#3A5245] text-[#FFFFFF] dark:text-[#F5F5F7] border border-[#3A5245]'
  } else {
    switch (params.status) {
      case 'LIQUIDADO':
        statusBadgeClasses =
          'bg-[#3A5245] text-[#FFFFFF] dark:text-[#F5F5F7] border border-[#3A5245]'
        break
      case 'ARCHIVADO':
        statusBadgeClasses =
          'bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 border border-transparent'
        break
      case 'PENDIENTE':
      default:
        statusBadgeClasses =
          'bg-transparent border border-[#1D1D1F]/15 dark:border-[#F5F5F7]/15 text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55'
        break
    }
  }

  const swipeEdgeClasses = 'border-l-4 border-l-[#3A5245] border-r-4 border-r-[#D04848]'

  const containerClasses = isPrized
    ? `bg-gradient-to-br from-[#FCF9F3] via-[#F7EFE0] to-[#EFE0C4] dark:from-[#262017] dark:via-[#1F1B15] dark:to-[#1D1D1F] border-[1.5px] border-[#C5A880] dark:border-[#C5A880]/75 ${swipeEdgeClasses} shadow-[0_4px_16px_rgba(197,168,128,0.18)] text-[#1D1D1F] dark:text-[#F5F5F7] rounded-[22px] p-5 hover:brightness-[0.98] active:scale-[0.99] transition-all cursor-pointer space-y-4 relative overflow-hidden`
    : `bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] rounded-[22px] border-y border-y-[#1D1D1F]/[0.07] dark:border-y-[#F5F5F7]/[0.08] ${swipeEdgeClasses} shadow-[0_2px_10px_rgba(29,29,31,0.04)] dark:shadow-none p-5 hover:shadow-md active:scale-[0.99] transition-all cursor-pointer space-y-4 relative overflow-hidden`

  return {
    isPrized,
    isCheckedWithoutPrize,
    isShared,
    isCollected,
    totalPrizeFormatted,
    userPrizeFormatted,
    isUserActive,
    statusBadgeLabel,
    statusBadgeClasses,
    containerClasses,
  }
}

/**
 * Indica si un décimo o participación ya ha sido comprobado en algún sorteo.
 */
export function isTicketChecked(ticket: {
  status: string
  last_checked_at?: string | null
  prize_amount_cents?: number | null
}): boolean {
  return (
    Boolean(ticket.last_checked_at) ||
    ticket.status === 'VALIDADO' ||
    ticket.status === 'LIQUIDADO' ||
    (ticket.prize_amount_cents || 0) > 0
  )
}

/**
 * Filtra la lista unificada de la pantalla principal según el selector:
 * - todos: todos los elementos
 * - premiados: únicamente comprobados con premio > 0
 * - sin_premio: únicamente comprobados con premio === 0
 * Los décimos pendientes de comprobar quedan excluidos de ambos filtros específicos.
 */
export function filterHomeTickets<
  T extends {
    ticket: {
      status: string
      last_checked_at?: string | null
      prize_amount_cents?: number | null
    }
  }
>(items: T[], filter: HomeTicketFilter): T[] {
  if (filter === 'todos') return items
  if (filter === 'premiados') {
    return items.filter(
      (item) => isTicketChecked(item.ticket) && (item.ticket.prize_amount_cents || 0) > 0
    )
  }
  return items.filter(
    (item) => isTicketChecked(item.ticket) && (item.ticket.prize_amount_cents || 0) === 0
  )
}

/**
 * Formatea la etiqueta de sorteo de forma inteligente:
 * - 22 de diciembre -> "Sorteo de Navidad"
 * - 6 de enero -> "Sorteo del Niño"
 * - Cualquier otra fecha -> "Sorteo: YYYY-MM-DD"
 */
export function formatDrawLabel(drawDate?: string | null): string {
  if (!drawDate) return ''
  const trimmed = drawDate.trim()
  if (/^\d{4}-12-22$/.test(trimmed) || trimmed.endsWith('-12-22')) {
    return 'Sorteo de Navidad'
  }
  if (/^\d{4}-01-06$/.test(trimmed) || trimmed.endsWith('-01-06')) {
    return 'Sorteo del Niño'
  }
  return `Sorteo: ${trimmed}`
}
