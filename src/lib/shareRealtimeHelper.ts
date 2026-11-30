export interface ShareRealtimeCandidate {
  id: string
  status?: string | null
  role?: string | null
  percentage?: number | string | null
  label?: string | null
  profiles?: {
    display_name?: string | null
    email?: string | null
  } | null
}

export interface NewlyAcceptedShare {
  id: string
  participantName: string
  percentage: number
}

function isAcceptedStatus(status: string | null | undefined): boolean {
  return String(status || '').trim().toUpperCase() === 'ACEPTADA'
}

function isPendingStatus(status: string | null | undefined): boolean {
  const normalized = String(status || '').trim().toUpperCase()
  return normalized === 'PENDIENTE' || normalized === 'PENDING'
}

function resolveParticipantName(item: ShareRealtimeCandidate): string {
  const displayName = item.profiles?.display_name?.trim()
  if (displayName) return displayName
  const email = item.profiles?.email?.trim()
  if (email) return email
  const label = item.label?.trim()
  if (label) return label
  return 'Un participante'
}

/**
 * Compara la lista anterior de participaciones con la actualizada y devuelve
 * las participaciones que acaban de pasar a 'ACEPTADA' (o nuevas participaciones
 * de tipo PARTICIPANTE recién aceptadas).
 */
export function findNewlyAcceptedShares(
  prevShares: ShareRealtimeCandidate[],
  nextShares: ShareRealtimeCandidate[]
): NewlyAcceptedShare[] {
  const prevById = new Map(prevShares.map((s) => [s.id, s]))
  const newlyAccepted: NewlyAcceptedShare[] = []

  for (const next of nextShares) {
    if (!isAcceptedStatus(next.status)) continue

    const prev = prevById.get(next.id)
    const transitionedFromPending = prev !== undefined && isPendingStatus(prev.status)
    const newlyInsertedParticipant =
      prev === undefined && String(next.role || '').toUpperCase() === 'PARTICIPANTE'

    if (transitionedFromPending || newlyInsertedParticipant) {
      newlyAccepted.push({
        id: next.id,
        participantName: resolveParticipantName(next),
        percentage: Number(next.percentage ?? 0),
      })
    }
  }

  return newlyAccepted
}

/**
 * Formatea el mensaje toast al detectar una participación recién reclamada.
 */
export function formatShareClaimedToast(claimed: NewlyAcceptedShare): string {
  return `¡${claimed.participantName} ha reclamado su participación del ${claimed.percentage} %!`
}

/**
 * Devuelve true si el modal QR/código abierto corresponde a una invitación o
 * participación que ya figura como 'ACEPTADA'.
 */
export function shouldAutoCloseShareModal(
  activeShareId: string | null | undefined,
  nextShares: ShareRealtimeCandidate[]
): boolean {
  if (!activeShareId) return false
  const match = nextShares.find((item) => item.id === activeShareId)
  if (!match) return false
  return isAcceptedStatus(match.status)
}
