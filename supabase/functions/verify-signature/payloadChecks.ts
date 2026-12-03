/**
 * Comprobaciones del documento firmado (payload canónico de buildCanonicalLegalPayload):
 * que se refiere a este décimo, a este usuario, a este acto y a la cuota real.
 * Módulo puro para poder probarlo con Node.
 */

export type SignedEventType = 'CUSTODY_CERTIFIED' | 'PARTICIPATION_SIGNED' | 'PARTICIPATION_RENOUNCED'

export const SIGNED_EVENT_TYPES: readonly SignedEventType[] = [
  'CUSTODY_CERTIFIED',
  'PARTICIPATION_SIGNED',
  'PARTICIPATION_RENOUNCED',
]

/** Antigüedad máxima del documento firmado (tiempo para escribir la contraseña o abrir AutoFirma). */
export const MAX_PAYLOAD_AGE_MS = 2 * 60 * 60 * 1000
export const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000

export interface TicketFacts {
  id: string
  number: string
  draw_date: string
  draw_name: string
  serie: string | null
  fraccion: string | null
  ticket_price: number | string | null
}

export interface ExpectedPayload {
  eventType: SignedEventType
  ticket: TicketFacts
  actorUserId: string
  sharePercentage: number | null
  photoSha256: string | null
  now: Date
}

export class PayloadCheckError extends Error {
  code = 'PAYLOAD_MISMATCH'
}

function samePercentage(a: unknown, b: number | null): boolean {
  if (b === null) return a === null || a === undefined
  const n = Number(a)
  return Number.isFinite(n) && Math.abs(n - b) < 0.005
}

/** Lanza PayloadCheckError si el documento firmado no corresponde a lo esperado. */
export function checkCanonicalPayload(payload: string, expected: ExpectedPayload): Record<string, unknown> {
  if (typeof payload !== 'string' || payload.length === 0 || payload.length > 4096) {
    throw new PayloadCheckError('Documento firmado vacío o demasiado largo.')
  }
  let data: Record<string, unknown>
  try {
    data = JSON.parse(payload)
  } catch {
    throw new PayloadCheckError('El documento firmado no tiene el formato esperado.')
  }
  if (!data || typeof data !== 'object' || data.v !== 1) {
    throw new PayloadCheckError('Versión del documento firmado no admitida.')
  }

  const t = expected.ticket
  const mismatch = (field: string) => {
    throw new PayloadCheckError(`El documento firmado no corresponde a este décimo o acto (${field}).`)
  }
  if (data.eventType !== expected.eventType) mismatch('tipo de acto')
  if (data.ticketId !== t.id) mismatch('décimo')
  if (data.actorUserId !== expected.actorUserId) mismatch('usuario')
  if (String(data.ticketNumber ?? '') !== String(t.number ?? '')) mismatch('número')
  if (String(data.drawDate ?? '') !== String(t.draw_date ?? '')) mismatch('fecha del sorteo')
  if (String(data.drawName ?? '') !== String(t.draw_name ?? '')) mismatch('sorteo')
  if (String(data.serie ?? '') !== String(t.serie || '001')) mismatch('serie')
  if (String(data.fraccion ?? '') !== String(t.fraccion || '01')) mismatch('fracción')
  if (Number(data.ticketPrice) !== Number(t.ticket_price || 20)) mismatch('precio')
  if (!samePercentage(data.sharePercentage, expected.sharePercentage)) mismatch('porcentaje')
  if ((data.photoSha256 ?? null) !== (expected.photoSha256 ?? null)) mismatch('foto del décimo')

  const ts = Date.parse(String(data.timestampIso ?? ''))
  if (!Number.isFinite(ts)) mismatch('fecha de firma')
  const age = expected.now.getTime() - ts
  if (age > MAX_PAYLOAD_AGE_MS || age < -MAX_CLOCK_SKEW_MS) {
    throw new PayloadCheckError('El documento firmado ha caducado. Vuelve a firmar.')
  }
  return data
}

/** Ruta de la foto del anverso: siempre dentro de la carpeta del usuario y del décimo. */
export function isValidCertificationPhotoPath(path: unknown, userId: string, ticketId: string): boolean {
  return (
    typeof path === 'string' &&
    path.length <= 300 &&
    path.startsWith(`${userId}/${ticketId}/`) &&
    /^[A-Za-z0-9-]+\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(path) &&
    !path.includes('..')
  )
}

/** Código de verificación legible (mismo formato que la app: MD-2026-A9F2-7C1D). */
export function generateVerificationCode(now = new Date()): string {
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join('')
  return `MD-${now.getFullYear()}-${hex.slice(0, 4)}-${hex.slice(4, 8)}`
}
