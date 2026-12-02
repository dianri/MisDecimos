/**
 * Fuente de respaldo para los sorteos en curso: JSON estáticos que publica el proyecto
 * NumerosLoteriaNavidad (Pablo Clemente Pérez) a partir de las páginas de RTVE.
 * https://github.com/pclemente/NumerosLoteriaNavidad
 *
 * Módulo puro (sin APIs de Deno) para poder probarlo con Node.
 *
 * Particularidades de la fuente (comprobadas el 02-12-2026):
 * - `*CurrentStatus.json` describe la temporada configurada: `{ year, status, state, ... }`.
 *   status: 0 no iniciado · 1 en curso · 2 terminado pendiente de verificación ·
 *   3 lista oficial disponible · 4 verificado con la lista oficial.
 * - `LoteriaNavidad.json` / `LoteriaElNino.json` CONSERVAN EL AÑO ANTERIOR (con status "4")
 *   hasta que hay resultados nuevos. Solo los ficheros nuevos llevan `year`. Por eso se exige
 *   que el año de ambos ficheros coincida con el del sorteo.
 * - Claves: número sin ceros a la izquierda. Valores: cadenas con euros POR BILLETE
 *   (10 décimos); hay que dividir entre 10.
 */

export const FALLBACK_SOURCE = 'rtve_pclemente'
export const FALLBACK_BASE_URL = 'https://api-loteria.pabloclementeperez.com/output/'
export const FALLBACK_FETCH_TIMEOUT_MS = 10_000
/** Minutos desde el inicio del sorteo tras los que El País sin datos se considera caído. */
export const ELPAIS_GRACE_MINUTES = 30
/** Antigüedad máxima del listado guardado antes de volver a descargarlo. */
export const FALLBACK_REFRESH_MS = 3 * 60 * 1000

export interface FallbackFiles {
  status: string
  list: string
}

export function fallbackFiles(drawType: string, drawDate: string): FallbackFiles {
  const isNino = drawType === 'EL_NINO' || drawDate.includes('-01-06')
  return isNino
    ? { status: 'LoteriaElNinoCurrentStatus.json', list: 'LoteriaElNino.json' }
    : { status: 'LoteriaNavidadCurrentStatus.json', list: 'LoteriaNavidad.json' }
}

/** Año al que pertenece un sorteo (El Niño de enero es su propio año). */
export function drawYearOf(drawDate: string): number {
  return parseInt(String(drawDate).slice(0, 4), 10)
}

export type FallbackStatus =
  | { kind: 'not_started' }
  | { kind: 'in_progress' }
  | { kind: 'ready'; status: number }
  | { kind: 'unavailable'; reason: string }

/** Interpreta `*CurrentStatus.json` para el año del sorteo. */
export function parseFallbackStatus(doc: unknown, expectedYear: number): FallbackStatus {
  if (!doc || typeof doc !== 'object') return { kind: 'unavailable', reason: 'estado vacío' }
  const d = doc as Record<string, unknown>
  if (Number(d.year) !== expectedYear) {
    return { kind: 'unavailable', reason: `la fuente está configurada para ${String(d.year)}` }
  }
  if (Number(d.error ?? 0) !== 0) return { kind: 'unavailable', reason: 'la fuente indica error' }
  const status = Number(d.status)
  if (!Number.isFinite(status)) return { kind: 'unavailable', reason: 'estado no válido' }
  if (status <= 0) return { kind: 'not_started' }
  if (status === 1) return { kind: 'in_progress' }
  return { kind: 'ready', status }
}

export type FallbackList =
  | { ok: true; status: number; prizes: Record<string, number> }
  | { ok: false; reason: string }

/**
 * Interpreta el listado completo. Devuelve los premios en CÉNTIMOS POR DÉCIMO con la
 * clave del número a 5 cifras. Solo acepta el listado del año del sorteo.
 */
export function parseFallbackList(doc: unknown, expectedYear: number): FallbackList {
  if (!doc || typeof doc !== 'object') return { ok: false, reason: 'listado vacío' }
  const d = doc as Record<string, unknown>
  if (Number(d.year) !== expectedYear) {
    return { ok: false, reason: 'el listado no es del año del sorteo' }
  }
  const status = Number(d.status)
  if (!Number.isFinite(status) || status < 2) return { ok: false, reason: 'listado incompleto' }

  const prizes: Record<string, number> = {}
  for (const [key, raw] of Object.entries(d)) {
    if (!/^\d{1,5}$/.test(key)) continue
    const perBilleteEuros = Number(raw)
    if (!Number.isFinite(perBilleteEuros) || perBilleteEuros < 0) {
      return { ok: false, reason: `importe no válido para ${key}` }
    }
    // euros por billete -> céntimos por décimo: (€ / 10) * 100
    prizes[key.padStart(5, '0')] = Math.round(perBilleteEuros * 10)
  }
  if (Object.keys(prizes).length < 1000) return { ok: false, reason: 'listado con muy pocos números' }
  return { ok: true, status, prizes }
}

/** Premio de un número (céntimos por décimo) según un listado ya interpretado. */
export function fallbackPrizeCents(prizes: Record<string, number>, cleanNumber: string): number {
  return prizes[String(cleanNumber).trim().padStart(5, '0')] ?? 0
}

/** ¿Ha pasado el margen de gracia de El País tras el inicio del sorteo? */
export function isElPaisGraceOver(now: Date, drawStart: Date): boolean {
  return now.getTime() - drawStart.getTime() >= ELPAIS_GRACE_MINUTES * 60 * 1000
}
