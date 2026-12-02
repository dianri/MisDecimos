/**
 * Lectura de la API pública de El País para los sorteos en curso (Navidad y El Niño).
 * Módulo puro (sin APIs de Deno) para poder probarlo con Node.
 *
 * Formato observado: `busqueda={"numero":12345,"premio":0,"timestamp":...,"status":4,"error":0}`
 * (antes del sorteo: `busqueda={"error":1}`).
 * - `premio`: euros por décimo.
 * - `status`: 0 = sin empezar, 1 = en curso, 2 = terminado (lista provisional),
 *   3 = terminado (lista semioficial), 4 = terminado (lista oficial).
 */

export const ELPAIS_FETCH_TIMEOUT_MS = 10_000

export type ElPaisFeedResult =
  | { kind: 'no_results' }
  | { kind: 'in_progress'; partialPrizeCents: number }
  | { kind: 'result'; prizeAmountCents: number; listStatus: 'provisional' | 'final'; status: number }
  | { kind: 'invalid'; reason: string }

export function buildElPaisUrl(cleanNumber: string, drawType: string, drawDate: string): string {
  const numInt = parseInt(cleanNumber, 10)
  const isNino = drawType === 'EL_NINO' || drawDate.includes('-01-06')
  return isNino
    ? `https://api.elpais.com/ws/LoteriaNinoPremiados?n=${numInt}`
    : `https://api.elpais.com/ws/LoteriaNavidadPremiados?n=${numInt}`
}

export function parseElPaisFeed(rawText: string, expectedNumber?: string): ElPaisFeedResult {
  const jsonText = String(rawText ?? '')
    .trim()
    .replace(/^busqueda\s*=\s*/, '')
    .replace(/;\s*$/, '')
    .trim()

  let data: Record<string, unknown>
  try {
    const parsed = JSON.parse(jsonText)
    if (!parsed || typeof parsed !== 'object') return { kind: 'invalid', reason: 'respuesta vacía' }
    data = parsed as Record<string, unknown>
  } catch {
    return { kind: 'invalid', reason: 'respuesta no es JSON' }
  }

  const status = Number(data.status ?? 0)
  if (Number(data.error) === 1 || status === 0) return { kind: 'no_results' }

  if (expectedNumber !== undefined && data.numero !== undefined) {
    if (Number(data.numero) !== parseInt(expectedNumber, 10)) {
      return { kind: 'invalid', reason: 'el número devuelto no coincide' }
    }
  }

  const premio = Number(data.premio ?? 0)
  if (!Number.isFinite(premio) || premio < 0) return { kind: 'invalid', reason: 'premio no válido' }
  const prizeAmountCents = Math.round(premio * 100)

  // Durante el sorteo aún faltan premios (pedrea, terminaciones, reintegros): no se registra nada
  if (status === 1) return { kind: 'in_progress', partialPrizeCents: prizeAmountCents }

  return {
    kind: 'result',
    prizeAmountCents,
    listStatus: status >= 4 ? 'final' : 'provisional',
    status,
  }
}
