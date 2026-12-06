/**
 * v1.35.0 · Reglas de reparto y re-firma (lógica pura, sin React ni Supabase).
 *
 * - Un décimo se reparte una sola vez y a partes iguales.
 * - Cuando ya se ha comprobado (premiado o no) no se puede compartir.
 * - Si alguien rechaza o renuncia, el servidor crea otra invitación del mismo porcentaje
 *   (`pending_invites.regenerated_from`).
 * - Si la participación de alguien aumenta después de firmar, se le pide volver a firmar.
 */

export type ListShareButton =
  | { kind: 'share'; label: string }
  | { kind: 'shared'; label: string; count: number }
  | { kind: 'not_shared'; label: string }

/** Número de personas con las que se ha compartido: participaciones aceptadas + invitaciones pendientes. */
export function countSharedWith(acceptedParticipants: number, pendingInvites: number): number {
  return Math.max(0, Math.floor(Number(acceptedParticipants) || 0)) +
    Math.max(0, Math.floor(Number(pendingInvites) || 0))
}

/**
 * Botón de compartir de la tarjeta del décimo (lista principal, solo propietario):
 * - Compartido con alguien → «Compartido con X» (abre el detalle del reparto).
 * - Sin compartir y ya comprobado → texto «No compartido».
 * - Sin compartir y sin comprobar → «Compartir».
 */
export function resolveListShareButton(params: {
  sharedWithCount: number
  checked: boolean
}): ListShareButton {
  const count = Math.max(0, Math.floor(Number(params.sharedWithCount) || 0))
  if (count > 0) {
    return { kind: 'shared', label: `Compartido con ${count}`, count }
  }
  if (params.checked) {
    return { kind: 'not_shared', label: 'No compartido' }
  }
  return { kind: 'share', label: 'Compartir' }
}

/** Etiqueta de una invitación creada automáticamente tras un rechazo o una renuncia. */
export function regeneratedInviteNote(regeneratedFrom: string | null | undefined): string | null {
  const v = String(regeneratedFrom || '').toUpperCase()
  if (v === 'RECHAZADA') return 'Nueva invitación: la anterior fue rechazada'
  if (v === 'RENUNCIADA') return 'Nueva invitación: la persona anterior renunció'
  return null
}

export type DeleteInviteMode = 'recuperar' | 'repartir'

export interface DeleteInviteOption {
  mode: DeleteInviteMode
  title: string
  description: string
}

/**
 * Opciones al eliminar una invitación pendiente:
 * - Recuperar: el porcentaje vuelve a tu parte.
 * - Repartir: a partes iguales entre tú, las participaciones aceptadas y las invitaciones pendientes
 *   (no disponible si el décimo ya se ha comprobado o si no queda nadie más con quien repartir).
 */
export function buildDeleteInviteOptions(params: {
  percentage: number
  /** Participaciones aceptadas con porcentaje (sin contar al propietario). */
  acceptedParticipants: number
  /** Invitaciones pendientes, incluida la que se elimina. */
  pendingInvites: number
  sharingClosed: boolean
}): DeleteInviteOption[] {
  const pct = formatPct(params.percentage)
  const options: DeleteInviteOption[] = [
    {
      mode: 'recuperar',
      title: `Recuperar el ${pct}`,
      description: 'El porcentaje vuelve a tu parte.',
    },
  ]
  const recipients =
    1 + Math.max(0, params.acceptedParticipants) + Math.max(0, params.pendingInvites - 1)
  if (!params.sharingClosed && recipients > 1) {
    options.push({
      mode: 'repartir',
      title: 'Repartir a partes iguales',
      description: `El ${pct} se reparte entre ${recipients} partes: tú, las participaciones aceptadas y las invitaciones pendientes.`,
    })
  }
  return options
}

function formatPct(value: number): string {
  const n = Number(value) || 0
  return `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })}\u00a0%`
}

/* ------------------------------------------------------------------------- */
/* Re-firma cuando la participación aumenta                                  */
/* ------------------------------------------------------------------------- */

export const PARTICIPATION_SIGNATURE_EVENT_TYPES = [
  'PARTICIPATION_SIGNED',
  'HANDWRITTEN_PARTICIPATION_SIGNED',
] as const

export interface SignatureEventLike {
  event_type: string
  participation_id?: string | null
  share_percentage?: number | string | null
  created_at?: string | null
  signature_b64?: string | null
  cert_serial?: string | null
}

function isValidSignatureEvent(ev: SignatureEventLike): boolean {
  if (ev.event_type === 'HANDWRITTEN_PARTICIPATION_SIGNED') return true
  if (ev.event_type === 'PARTICIPATION_SIGNED') return Boolean(ev.signature_b64 && ev.cert_serial)
  return false
}

/**
 * Porcentaje de la última firma (manuscrita o digital) de cada participación.
 * Una renuncia posterior anula la firma.
 */
export function latestSignedPercentageByShare(
  events: readonly SignatureEventLike[]
): Map<string, number> {
  const sorted = [...events].sort((a, b) =>
    String(a.created_at || '').localeCompare(String(b.created_at || ''))
  )
  const out = new Map<string, number>()
  for (const ev of sorted) {
    if (!ev.participation_id) continue
    if (ev.event_type === 'PARTICIPATION_RENOUNCED') {
      out.delete(ev.participation_id)
      continue
    }
    if (!isValidSignatureEvent(ev)) continue
    const pct = Number(ev.share_percentage)
    if (Number.isFinite(pct)) out.set(ev.participation_id, pct)
  }
  return out
}

export interface ResignState {
  needsResign: boolean
  signedPercentage: number | null
  currentPercentage: number
}

/** La participación está firmada pero ha mejorado desde la última firma. */
export function evaluateResign(
  currentPercentage: number | string | null | undefined,
  signedPercentage: number | null | undefined
): ResignState {
  const current = Number(currentPercentage) || 0
  const signed = signedPercentage == null ? null : Number(signedPercentage)
  const needsResign =
    signed != null && Number.isFinite(signed) && Math.round(current * 100) > Math.round(signed * 100)
  return { needsResign, signedPercentage: signed, currentPercentage: current }
}

/** «Tu participación ha mejorado del 25 % al 33,33 %: vuelve a firmar». */
export function buildResignBanner(signed: number, current: number): string {
  return `Tu participación ha mejorado del ${formatPct(signed)} al ${formatPct(current)}: vuelve a firmar el acuerdo para que recoja el nuevo porcentaje.`
}

/** Texto para el propietario sobre un partícipe que debe volver a firmar. */
export function buildOwnerResignNote(name: string, signed: number, current: number): string {
  return `${name} debe volver a firmar: su participación ha pasado del ${formatPct(signed)} al ${formatPct(current)}.`
}

/**
 * Firma manuscrita más reciente de una participación (o del custodio si `participationId` es null).
 * Desde v1.35.0 un partícipe puede tener varias (historial); el acuerdo y el PDF muestran la última.
 */
export function pickLatestHandwrittenSignature<
  T extends { participation_id?: string | null; signer_role?: string | null; signer_user_id?: string | null; signed_at?: string | null }
>(
  signatures: readonly T[],
  match: { participationId?: string | null; signerUserId?: string | null; role?: 'custodian' | 'participant' }
): T | undefined {
  let latest: T | undefined
  for (const s of signatures) {
    if (match.role && s.signer_role !== match.role) continue
    if (match.participationId !== undefined && match.participationId !== null) {
      if (s.participation_id !== match.participationId) continue
    }
    if (match.signerUserId && s.signer_user_id !== match.signerUserId) continue
    if (!latest || String(s.signed_at || '') >= String(latest.signed_at || '')) latest = s
  }
  return latest
}

/**
 * Deja solo la firma manuscrita más reciente de cada firmante (custodio por décimo,
 * partícipe por participación). Es la que se muestra en el acuerdo y en el PDF.
 */
export function keepLatestHandwrittenPerSigner<
  T extends { participation_id?: string | null; signer_role?: string | null; signer_user_id?: string | null; signed_at?: string | null }
>(signatures: readonly T[]): T[] {
  const byKey = new Map<string, T>()
  for (const s of signatures) {
    const key =
      s.signer_role === 'participant'
        ? `p:${s.participation_id ?? s.signer_user_id ?? ''}`
        : `c:${s.signer_user_id ?? ''}`
    const prev = byKey.get(key)
    if (!prev || String(s.signed_at || '') >= String(prev.signed_at || '')) byKey.set(key, s)
  }
  return signatures.filter((s) => [...byKey.values()].includes(s))
}
