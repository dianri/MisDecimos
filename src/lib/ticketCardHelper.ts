import { userShareCents } from './shareAmountAllocation.ts'
/**
 * Pestañas de la lista principal (v1.32.0): «Décimos» (los que guardas tú, compartidos o no),
 * «Participaciones» (partes de décimos que guarda otra persona) y «Premiados» (de ambos).
 */
export type HomeTicketFilter = 'decimos' | 'participaciones' | 'premiados'

export const DEFAULT_HOME_FILTER: HomeTicketFilter = 'decimos'

/** Convierte un valor guardado o de la URL en una pestaña válida (los antiguos «todos»/«compartidos» → Décimos). */
export function normalizeHomeFilter(value: unknown): HomeTicketFilter {
  if (value === 'decimos' || value === 'participaciones' || value === 'premiados') return value
  return DEFAULT_HOME_FILTER
}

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

  const containerClasses = isPrized
    ? `bg-gradient-to-br from-[#FCF9F3] via-[#F7EFE0] to-[#EFE0C4] dark:from-[#262017] dark:via-[#1F1B15] dark:to-[#1D1D1F] border-[1.5px] border-[#C5A880] dark:border-[#C5A880]/75 shadow-[0_4px_16px_rgba(197,168,128,0.18)] text-[#1D1D1F] dark:text-[#F5F5F7] rounded-[22px] p-5 hover:brightness-[0.98] active:scale-[0.99] transition-all cursor-pointer space-y-4 relative overflow-hidden`
    : `bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-[0_2px_10px_rgba(29,29,31,0.04)] dark:shadow-none p-5 hover:shadow-md active:scale-[0.99] transition-all cursor-pointer space-y-4 relative overflow-hidden`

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
 * - decimos: los décimos que guardas tú (`isOwner`), compartidos o no
 * - participaciones: las participaciones que te han dado en décimos de otra persona
 * - premiados: únicamente comprobados con premio > 0 (de las dos)
 */
export function filterHomeTickets<
  T extends {
    isOwner: boolean
    ticket: {
      status: string
      last_checked_at?: string | null
      prize_amount_cents?: number | null
    }
  }
>(items: T[], filter: HomeTicketFilter): T[] {
  if (filter === 'decimos') return items.filter((item) => item.isOwner)
  if (filter === 'participaciones') return items.filter((item) => !item.isOwner)
  return items.filter(
    (item) => isTicketChecked(item.ticket) && (item.ticket.prize_amount_cents || 0) > 0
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

/**
 * Pestaña inicial (v1.37.0): si no tienes décimos propios pero sí participaciones, se abre
 * «Participaciones». Solo se aplica cuando no se ha pedido otra pestaña (enlace o vuelta atrás).
 */
export function resolveInitialHomeFilter(params: {
  explicitFilter: boolean
  ownCount: number
  participationCount: number
}): HomeTicketFilter | null {
  if (params.explicitFilter) return null
  if (params.ownCount === 0 && params.participationCount > 0) return 'participaciones'
  return null
}

/**
 * v1.41.0: vista previa de las notas privadas en la tarjeta de la lista.
 * Una sola línea (saltos y espacios colapsados); `null` si no hay notas.
 * El recorte con «…» lo hace el CSS (`truncate`) según el ancho disponible.
 */
export function resolveCardNotePreview(notes?: string | null): string | null {
  if (typeof notes !== 'string') return null
  const compact = notes.replace(/\s+/g, ' ').trim()
  return compact.length > 0 ? compact : null
}
