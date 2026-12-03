/**
 * Cantidad de décimos del mismo número registrados juntos (tickets.decimo_count, 1-10).
 * Las fuentes de resultados dan el premio por décimo; el total es premio × cantidad.
 */
export const MAX_DECIMOS_PER_TICKET = 10

export function normalizeDecimoCount(value: unknown): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(MAX_DECIMOS_PER_TICKET, n)
}

export function totalPrizeCents(prizePerDecimoCents: number, decimoCount: unknown): number {
  return Math.round(Number(prizePerDecimoCents) || 0) * normalizeDecimoCount(decimoCount)
}
