import React from 'react'
import {
  computeCollectedPercentage,
  formatEuroAmount,
  type PrizesSummaryResult,
} from '../../lib/prizesSummary'
import { ListSummaryCard } from './ListSummaryCard'

export interface PrizesHeroCardProps {
  summary: PrizesSummaryResult
}

/**
 * Resumen de la pestaña Premiados: solo «Ganado» con el importe en verde y la barra de Cobrado.
 * (El dinero jugado se muestra en la pestaña Todos.)
 */
export const PrizesHeroCard: React.FC<PrizesHeroCardProps> = ({ summary }) => (
  <ListSummaryCard
    label="Ganado"
    value={formatEuroAmount(summary.totalPrizeEuros)}
    tone="emerald"
    footerLabel={
      <>
        Cobrado:{' '}
        <span className="font-medium text-gray-700 dark:text-gray-300">
          {formatEuroAmount(summary.totalCollectedEuros)}
        </span>
      </>
    }
    percent={computeCollectedPercentage(summary.totalCollectedCents, summary.totalPrizeCents)}
    progressLabel="Progreso de cobro"
  />
)
