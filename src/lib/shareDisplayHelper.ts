export interface ShareDisplayCandidate {
  custom_label?: string | null
  label?: string | null
  status?: string | null
  shared_at?: string | null
  profiles?: {
    display_name?: string | null
    email?: string | null
  } | null
}

export type ShareBadgeState =
  | 'ENVIADA'
  | 'PENDIENTE'
  | 'ACEPTADA'
  | 'RENUNCIADA'
  | 'RECHAZADA'
  | 'CANCELADA'

const LEGACY_DEFAULT_PART_RE = /^Parte\s+\d+$/i

/**
 * Resuelve el nombre visible de una participación o invitación:
 * 1. Nombre/email real del perfil del partícipe aceptado (`profiles`): bloqueado (v1.42.0)
 * 2. Nota privada del propietario (`custom_label`, rellenado en memoria desde
 *    `share_owner_notes` solo para el propietario): nombre provisional de invitaciones pendientes
 * 3. Etiqueta no genérica (`label` distinta de "Parte N")
 * 4. Nomenclatura por defecto: "Participación 1", "Participación 2", ...
 */
export function getShareDisplayName(
  share: ShareDisplayCandidate,
  index: number
): string {
  const displayName = share.profiles?.display_name?.trim()
  if (displayName) return displayName

  const email = share.profiles?.email?.trim()
  if (email) return email

  const custom = share.custom_label?.trim()
  if (custom) return custom

  const label = share.label?.trim()
  if (label && !LEGACY_DEFAULT_PART_RE.test(label)) {
    return label
  }

  return `Participación ${index + 1}`
}

/**
 * Determina el estado visual de la píldora de una participación/invitación:
 * - 'ENVIADA' cuando status === 'PENDIENTE' y shared_at tiene fecha
 * - 'PENDIENTE' cuando status === 'PENDIENTE' y shared_at es null
 * - 'ACEPTADA' / 'RENUNCIADA' / 'RECHAZADA' / 'CANCELADA' según status
 */
export function getShareBadgeState(
  share: Pick<ShareDisplayCandidate, 'status' | 'shared_at'>
): ShareBadgeState {
  const normalized = String(share.status || 'PENDIENTE').trim().toUpperCase()
  if (normalized === 'PENDIENTE') {
    const hasSharedAt = Boolean(share.shared_at && String(share.shared_at).trim().length > 0)
    return hasSharedAt ? 'ENVIADA' : 'PENDIENTE'
  }
  if (
    normalized === 'ACEPTADA' ||
    normalized === 'RENUNCIADA' ||
    normalized === 'RECHAZADA' ||
    normalized === 'CANCELADA'
  ) {
    return normalized
  }
  return 'PENDIENTE'
}

/**
 * Ordena participaciones o invitaciones de forma estrictamente determinista
 * por fecha de creación ascendente y desempate por id, evitando saltos al editar
 * custom_label o shared_at.
 */
export function sortSharesDeterministically<
  T extends { created_at?: string | null; id: string },
>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const timeA = a.created_at ? Date.parse(a.created_at) : 0
    const timeB = b.created_at ? Date.parse(b.created_at) : 0
    if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
      return timeA - timeB
    }
    const strA = a.created_at || ''
    const strB = b.created_at || ''
    if (strA !== strB) return strA.localeCompare(strB)
    return a.id.localeCompare(b.id)
  })
}

/**
 * Resuelve shared_at priorizando ownership_shares.shared_at con respaldo en
 * pending_invites.shared_at.
 */
export function resolveEffectiveSharedAt(
  shareSharedAt?: string | null,
  inviteSharedAt?: string | null
): string | null {
  const fromShare = shareSharedAt?.trim()
  if (fromShare) return fromShare
  const fromInvite = inviteSharedAt?.trim()
  if (fromInvite) return fromInvite
  return null
}

/** v1.42.0: notas privadas del propietario por participación o invitación (`share_owner_notes`). */
export type OwnerNoteTargetType = 'share' | 'invite'
export type OwnerNotesMap = Record<string, string>

export function ownerNoteKey(type: OwnerNoteTargetType, id: string): string {
  return `${type}:${id}`
}

export function buildOwnerNotesMap(
  rows: ReadonlyArray<{ target_type: string; target_id: string; note: string }> | null | undefined
): OwnerNotesMap {
  const map: OwnerNotesMap = {}
  for (const row of rows || []) {
    const note = row.note?.trim()
    if (!note) continue
    if (row.target_type === 'share' || row.target_type === 'invite') {
      map[ownerNoteKey(row.target_type, row.target_id)] = note
    }
  }
  return map
}

export interface OwnerNoteSource {
  type: OwnerNoteTargetType
  id: string
}

/**
 * Copia en memoria las notas privadas del propietario en `custom_label` (solo para su pantalla).
 * Una participación aceptada hereda la nota que tenía su invitación hasta que se edite la suya;
 * `owner_note_source` indica dónde está guardada la nota que se ve.
 */
export function applyOwnerNotes<
  S extends { id: string; user_id: string; custom_label?: string | null },
  I extends {
    id: string
    status?: string | null
    accepted_by_user_id?: string | null
    accepted_at?: string | null
    custom_label?: string | null
  },
>(
  shares: S[],
  invites: I[],
  notes: OwnerNotesMap
): {
  shares: Array<S & { owner_note_source: OwnerNoteSource | null }>
  invites: Array<I & { owner_note_source: OwnerNoteSource | null }>
} {
  const decoratedInvites = invites.map((invite) => {
    const note = notes[ownerNoteKey('invite', invite.id)] ?? null
    return {
      ...invite,
      custom_label: note,
      owner_note_source: note ? ({ type: 'invite', id: invite.id } as OwnerNoteSource) : null,
    }
  })

  const decoratedShares = shares.map((share) => {
    const ownNote = notes[ownerNoteKey('share', share.id)]
    if (ownNote) {
      return { ...share, custom_label: ownNote, owner_note_source: { type: 'share', id: share.id } as OwnerNoteSource }
    }
    const acceptedInvite = invites
      .filter(
        (inv) =>
          inv.accepted_by_user_id === share.user_id &&
          String(inv.status || '').toUpperCase() === 'ACEPTADA' &&
          notes[ownerNoteKey('invite', inv.id)]
      )
      .sort((a, b) => String(b.accepted_at || '').localeCompare(String(a.accepted_at || '')))[0]
    if (acceptedInvite) {
      return {
        ...share,
        custom_label: notes[ownerNoteKey('invite', acceptedInvite.id)],
        owner_note_source: { type: 'invite', id: acceptedInvite.id } as OwnerNoteSource,
      }
    }
    return { ...share, custom_label: null, owner_note_source: null }
  })

  return { shares: decoratedShares, invites: decoratedInvites }
}
