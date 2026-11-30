import React from 'react'
import {
  computeCollectedPercentage,
  formatEuroAmount,
  formatNetBalancePill,
  resolvePrizeAmountSizeClass,
  type PrizesSummaryResult,
} from '../../lib/prizesSummary'

export interface PrizesHeroCardProps {
  summary: PrizesSummaryResult
}

/**
 * Franja horizontal compacta y neutra con Ganado (arriba izquierda),
 * Jugado (arriba derecha) y bloque inferior exclusivo para Cobrado + progreso.
 */
export const PrizesHeroCard: React.FC<PrizesHeroCardProps> = ({ summary }) => {
  const netCents = summary.totalPrizeCents - summary.totalPlayedCents
  const prizeFormatted = formatEuroAmount(summary.totalPrizeEuros)
  const netFormatted = formatNetBalancePill(netCents)
  const amountSizeClass = resolvePrizeAmountSizeClass(prizeFormatted)
  const collectedPercent = computeCollectedPercentage(
    summary.totalCollectedCents,
    summary.totalPrizeCents
  )

  return (
    <div className="rounded-2xl px-4 py-3 bg-gray-100/85 dark:bg-[#161618] border border-gray-200/75 dark:border-white/[0.06]">
      {/* Fila superior: Ganado (izquierda) y Jugado (derecha) */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Ganado
          </span>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span
              className={`${amountSizeClass} font-bold tabular-nums text-gray-900 dark:text-white leading-tight`}
            >
              {prizeFormatted}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0 ${
                netCents > 0
                  ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-gray-200/80 text-gray-600 dark:bg-white/10 dark:text-gray-300'
              }`}
            >
              {netFormatted}
            </span>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Jugado
          </span>
          <span className="mt-0.5 block text-sm sm:text-base font-semibold tabular-nums text-gray-700 dark:text-gray-200">
            {formatEuroAmount(summary.totalPlayedEuros)}
          </span>
        </div>
      </div>

      {/* Bloque inferior exclusivo para Cobrado + Barra de progreso */}
      <div className="mt-2.5 pt-2 border-t border-gray-200/60 dark:border-white/[0.05]">
        <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 tabular-nums">
          <span>
            Cobrado:{' '}
            <span className="font-medium text-gray-700 dark:text-gray-300">
              {formatEuroAmount(summary.totalCollectedEuros)}
            </span>
          </span>
          <span>{collectedPercent} %</span>
        </div>

        <div
          aria-label="Progreso de cobro"
          className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
        >
          <div
            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
            style={{ width: `${collectedPercent}%` }}
          />
        </div>
      </div>
    </div>
  )
}
