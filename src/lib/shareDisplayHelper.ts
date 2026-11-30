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
 * 1. Alias personalizado editado por el propietario (`custom_label`)
 * 2. Nombre/email del perfil del partícipe aceptado (`profiles`)
 * 3. Etiqueta no genérica (`label` distinta de "Parte N")
 * 4. Nomenclatura por defecto: "Participación 1", "Participación 2", ...
 */
export function getShareDisplayName(
  share: ShareDisplayCandidate,
  index: number
): string {
  const custom = share.custom_label?.trim()
  if (custom) return custom

  const displayName = share.profiles?.display_name?.trim()
  if (displayName) return displayName

  const email = share.profiles?.email?.trim()
  if (email) return email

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
