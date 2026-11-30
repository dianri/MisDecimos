import React from 'react'
import {
  formatEuroAmount,
  formatNetBalancePill,
  resolvePrizeAmountSizeClass,
  type PrizesSummaryResult,
} from '../../lib/prizesSummary'

export interface PrizesHeroCardProps {
  summary: PrizesSummaryResult
}

/**
 * Franja horizontal compacta y neutra con el resumen financiero de
 * Ganado, balance neto (Ganado - Jugado), Jugado, Cobrado y barra de progreso.
 */
export const PrizesHeroCard: React.FC<PrizesHeroCardProps> = ({ summary }) => {
  const netCents = summary.totalPrizeCents - summary.totalPlayedCents
  const prizeFormatted = formatEuroAmount(summary.totalPrizeEuros)
  const netFormatted = formatNetBalancePill(netCents)
  const amountSizeClass = resolvePrizeAmountSizeClass(prizeFormatted)

  const collectedPercent =
    summary.totalPrizeCents > 0
      ? Math.min(100, Math.round((summary.totalCollectedCents / summary.totalPrizeCents) * 100))
      : 0

  return (
    <div className="rounded-2xl px-4 py-3 bg-gray-100/85 dark:bg-[#161618] border border-gray-200/75 dark:border-white/[0.06]">
      {/* Fila superior: etiqueta sutil + importe principal y píldora de balance neto */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400 shrink-0">
          Ganado
        </span>

        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`${amountSizeClass} font-bold tabular-nums text-gray-900 dark:text-white truncate`}
          >
            {prizeFormatted}
          </span>

          <span
            className={`text-xs font-semibold px-2 py-0.5 rounded-full tabular-nums whitespace-nowrap shrink-0 ${
              netCents > 0
                ? 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'bg-gray-200/80 text-gray-600 dark:bg-white/10 dark:text-gray-300'
            }`}
          >
            {netFormatted}
          </span>
        </div>
      </div>

      {/* Fila inferior: Jugado y Cobrado */}
      <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-gray-500 dark:text-gray-400 tabular-nums">
        <span>Jugado: {formatEuroAmount(summary.totalPlayedEuros)}</span>
        <span>Cobrado: {formatEuroAmount(summary.totalCollectedEuros)}</span>
      </div>

      {/* Barra de progreso ultrafina */}
      <div
        aria-label="Progreso de cobro"
        className="mt-2 h-1 w-full rounded-full bg-gray-200 dark:bg-white/10 overflow-hidden"
      >
        <div
          className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400 transition-all duration-300"
          style={{ width: `${collectedPercent}%` }}
        />
      </div>
    </div>
  )
}
