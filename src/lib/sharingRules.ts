/**
 * v1.35.0 · Reglas de reparto y re-firma (lógica pura, sin React ni Supabase).
 *
 * - Un décimo se reparte una sola vez y a partes iguales.
 * - Cuando ya se ha comprobado (premiado o no) no se puede compartir.
 * - Si alguien rechaza o renuncia, el servidor crea otra invitación del mismo porcentaje
 *   (`pending_invites.regenerated_from`).
 * - Si la participación de alguien aumenta después de firmar, la firma sigue valiendo (v1.36.0):
 *   el cambio se anota en el anexo del documento.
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
/* Cambios de porcentaje en el anexo del documento (v1.36.0)                 */
/* ------------------------------------------------------------------------- */

export interface ShareChangeAuditLike {
  action: string
  created_at: string
  percentage?: number | string | null
  metadata?: unknown
}

export interface ShareChangeHistoryItem {
  created_at: string
  event_type:
    | 'INVITE_REJECTED_REGENERATED'
    | 'INVITE_DELETED_RECOVERED'
    | 'INVITE_DELETED_REDISTRIBUTED'
    | 'SHARES_EQUALIZED'
  label: string
  detail: string
}

function metaOf(ev: ShareChangeAuditLike): Record<string, unknown> {
  return ev.metadata && typeof ev.metadata === 'object' ? (ev.metadata as Record<string, unknown>) : {}
}

/**
 * Cambios de porcentaje que se anotan en el anexo cronológico del PDF del acuerdo.
 * Un aumento por reparto no obliga a volver a firmar: las firmas existentes siguen siendo válidas.
 */
export function buildShareChangeHistory(
  auditEvents: readonly ShareChangeAuditLike[]
): ShareChangeHistoryItem[] {
  const out: ShareChangeHistoryItem[] = []
  for (const ev of auditEvents) {
    const pct = formatPct(Number(ev.percentage) || 0)
    const meta = metaOf(ev)
    if (ev.action === 'PARTICIPACION_RECHAZADA') {
      out.push({
        created_at: ev.created_at,
        event_type: 'INVITE_REJECTED_REGENERATED',
        label: 'Invitación rechazada',
        detail: meta.regenerated_invite_id
          ? `Se rechazó una invitación del ${pct}; se creó otra invitación del mismo porcentaje.`
          : `Se rechazó una invitación del ${pct}.`,
      })
    } else if (ev.action === 'PARTICIPACION_CANCELADA') {
      if (String(meta.mode || '') === 'repartir') {
        const each = formatPct(Number(meta.each_percentage) || 0)
        const parts = Math.max(0, Math.floor(Number(meta.recipients) || 0))
        out.push({
          created_at: ev.created_at,
          event_type: 'INVITE_DELETED_REDISTRIBUTED',
          label: 'Reparto a partes iguales',
          detail: `Se eliminó una invitación del ${pct} y se repartió a partes iguales entre ${parts} partes (${each} cada una). Las firmas existentes siguen siendo válidas con el nuevo porcentaje.`,
        })
      } else {
        out.push({
          created_at: ev.created_at,
          event_type: 'INVITE_DELETED_RECOVERED',
          label: 'Invitación eliminada',
          detail: `Se eliminó una invitación del ${pct}; el porcentaje vuelve al propietario.`,
        })
      }
    } else if (ev.action === 'REPARTO_IGUALADO') {
      // v1.39.0: el propietario iguala todas las participaciones desde su tarjeta
      const each = formatPct(Number(meta.each_percentage) || 0)
      const parts = Math.max(0, Math.floor(Number(meta.recipients) || 0))
      out.push({
        created_at: ev.created_at,
        event_type: 'SHARES_EQUALIZED',
        label: 'Reparto igualado',
        detail: `El propietario repartió el décimo a partes iguales entre ${parts} partes (${each} cada una). Las firmas existentes siguen siendo válidas con el nuevo porcentaje.`,
      })
    }
  }
  return out.sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)))
}

/**
 * Firma manuscrita más reciente de una participación (o del custodio si `participationId` es null).
 * Entre v1.35.0 y v1.36.0 un partícipe pudo firmar varias veces; el acuerdo y el PDF muestran la última.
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

/**
 * v1.38.0: en un reparto a partes iguales el propietario se queda el resto de centésimas
 * (p. ej. 33,34 % frente a 33,33 %). En pantalla se muestra el mismo porcentaje que los demás
 * (o 0 % si no participa) para evitar desconfianzas; los importes siguen usando el valor real.
 */
export function visibleOwnerPercent(ownerPercent: number, otherPercents: number[]): number {
  const owner = Number(ownerPercent) || 0
  const others = otherPercents.map((p) => Number(p) || 0).filter((p) => p > 0)
  if (others.length === 0) return owner
  const first = others[0]
  if (!others.every((p) => Math.abs(p - first) < 0.001)) return owner
  if (Math.abs(owner - first) < 0.1) return first
  if (owner < 0.1) return 0
  return owner
}

/**
 * v1.39.0: ¿el reparto actual NO es a partes iguales? Reproduce el cálculo de
 * `equalize_ticket_shares`: el propietario entra si tiene al menos 0,10 %; partes truncadas
 * a centésimas y el resto para el propietario.
 */
export function needsEqualization(ownerPercent: number, otherPercents: number[]): boolean {
  const owner = Math.round((Number(ownerPercent) || 0) * 100)
  const others = otherPercents.map((p) => Math.round((Number(p) || 0) * 100)).filter((p) => p > 0)
  if (others.length === 0) return false
  const ownerIn = owner >= 10
  const pool = owner + others.reduce((a, b) => a + b, 0)
  const each = Math.floor(pool / (others.length + (ownerIn ? 1 : 0)))
  const ownerNew = pool - each * others.length
  return others.some((p) => p !== each) || owner !== ownerNew
}
