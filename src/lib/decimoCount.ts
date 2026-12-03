/**
 * Varios décimos del mismo número registrados juntos (tickets.decimo_count, 1-10).
 * ticket_price y prize_amount_cents son importes totales; las participaciones son
 * porcentajes del conjunto. El servidor fija la cantidad al dar de alta el décimo.
 */
export const MAX_DECIMOS_PER_TICKET = 10

export function normalizeDecimoCount(value: unknown): number {
  const n = Math.floor(Number(value))
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(MAX_DECIMOS_PER_TICKET, n)
}

/** «1 décimo», «3 décimos». */
export function formatDecimoCount(count: unknown): string {
  const n = normalizeDecimoCount(count)
  return n === 1 ? '1 décimo' : `${n} décimos`
}

/** Precio de un décimo a partir del importe total guardado. */
export function perDecimoPrice(totalPrice: unknown, count: unknown): number {
  const total = Number(totalPrice)
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 20 * normalizeDecimoCount(count)
  return Math.round((safeTotal / normalizeDecimoCount(count)) * 100) / 100
}

/** Porcentaje que equivale a `decimos` décimos sobre el total (2 decimales). */
export function percentForDecimos(decimos: number, count: unknown): number {
  const total = normalizeDecimoCount(count)
  const k = Math.max(0, Math.min(total, Math.floor(decimos)))
  return Math.round((k / total) * 10000) / 100
}

/** Botones rápidos «1 décimo», «2 décimos»… que caben en el porcentaje disponible. */
export function buildDecimoPresets(
  count: unknown,
  availablePercentage: number
): Array<{ decimos: number; percentage: number; label: string }> {
  const total = normalizeDecimoCount(count)
  if (total <= 1) return []
  const presets: Array<{ decimos: number; percentage: number; label: string }> = []
  for (let k = 1; k < total; k++) {
    const percentage = percentForDecimos(k, total)
    if (percentage > availablePercentage + 0.001) break
    presets.push({ decimos: k, percentage, label: formatDecimoCount(k) })
  }
  return presets
}

/**
 * Texto de equivalencia de un porcentaje: «equivale a 1 décimo (20,00 €)»,
 * «equivale a 1,5 décimos (30,00 €)». Vacío si solo hay un décimo.
 */
export function describePercentInDecimos(
  percentage: number,
  count: unknown,
  totalPrice: unknown
): string {
  const total = normalizeDecimoCount(count)
  if (total <= 1) return ''
  const decimos = Math.round(((Number(percentage) || 0) * total) / 100 * 100) / 100
  const euros = Math.round(perDecimoPrice(totalPrice, total) * decimos * 100) / 100
  const decimosTxt = decimos.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  const eurosTxt = euros.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `equivale a ${decimosTxt} ${decimos === 1 ? 'décimo' : 'décimos'} (${eurosTxt} €)`
}
