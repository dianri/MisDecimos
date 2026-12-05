import { normalizeDecimoCount } from './decimoCount.ts'

/** Precio de un décimo cuando el servidor no envía el importe (invitaciones antiguas). */
const DEFAULT_DECIMO_EURO = 20

/**
 * Importe de una participación a partir de la vista previa de la invitación.
 * `ticket_price` es el importe total (todos los décimos del mismo número), así que con
 * 2 décimos de 20 € y un 50 % el resultado es 20 € de 40 €, no 10 € de 20 €.
 */
export function computeInviteAmounts(preview: {
  percentage: number | string
  ticket_price?: number | string | null
  decimo_count?: number | null
}): { shareEuros: number; totalEuros: number } {
  const price = Number(preview.ticket_price)
  const totalEuros =
    Number.isFinite(price) && price > 0
      ? price
      : DEFAULT_DECIMO_EURO * normalizeDecimoCount(preview.decimo_count)
  const pct = Number(preview.percentage)
  const safePct = Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0
  const shareCents = Math.round(totalEuros * safePct)
  return { shareEuros: shareCents / 100, totalEuros }
}
