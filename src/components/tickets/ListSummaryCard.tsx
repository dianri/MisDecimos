import React from 'react'
import { resolvePrizeAmountSizeClass } from '../../lib/prizesSummary'

export type ListSummaryTone = 'gold' | 'green' | 'emerald'

export interface ListSummaryCardProps {
  /** Etiqueta superior (ej. «Jugado», «Compartes con», «Ganado»). */
  label: string
  /** Valor destacado en la píldora (importe o número de personas). */
  value: string
  tone: ListSummaryTone
  /** Texto de la barra inferior, a la izquierda (ej. «Sorteados: 3 de 5»). */
  footerLabel: React.ReactNode
  /** Porcentaje 0-100 de la barra inferior. */
  percent: number
  progressLabel: string
}

const TONES: Record<ListSummaryTone, { pill: string; bar: string }> = {
  gold: {
    pill: 'bg-[#C5A880]/20 dark:bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]',
    bar: 'bg-[#C5A880]',
  },
  green: {
    pill: 'bg-[#3A5245]/10 dark:bg-[#3A5245]/40 text-[#2B3F34] dark:text-[#A8CEB9]',
    bar: 'bg-[#3A5245] dark:bg-[#7FB08F]',
  },
  emerald: {
    pill: 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
    bar: 'bg-emerald-600 dark:bg-emerald-500',
  },
}

/**
 * Tarjeta resumen discreta de las pestañas de la lista (Todos · Compartidos · Premiados):
 * etiqueta y valor en píldora arriba, y una barra de progreso con su porcentaje abajo.
 */
export const ListSummaryCard: React.FC<ListSummaryCardProps> = ({
  label,
  value,
  tone,
  footerLabel,
  percent,
  progressLabel,
}) => {
  const safePercent = Math.min(100, Math.max(0, Math.round(percent || 0)))
  const toneClasses = TONES[tone]

  return (
    <div className="rounded-2xl px-4 py-3 bg-gray-100/85 dark:bg-[#161618] border border-gray-200/75 dark:border-white/[0.06]">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-[11px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
          {label}
        </span>
        <span
          className={`inline-flex items-center rounded-full px-3 py-0.5 font-bold tabular-nums whitespace-nowrap ${resolvePrizeAmountSizeClass(value)} ${toneClasses.pill}`}
        >
          {value}
        </span>
      </div>

      <div className="mt-2.5 pt-2 border-t border-gray-200/60 dark:border-white/[0.05]">
        <div className="flex items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400 tabular-nums">
          <span className="min-w-0 truncate">{footerLabel}</span>
          <span className="shrink-0">{safePercent} %</span>
        </div>
        <div
          aria-label={progressLabel}
          className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/10"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${toneClasses.bar}`}
            style={{ width: `${safePercent}%` }}
          />
        </div>
      </div>
    </div>
  )
}
