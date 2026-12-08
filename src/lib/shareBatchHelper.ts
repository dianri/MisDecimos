export interface ShareableInviteItem {
  id: string
  short_code: string
  invite_token: string
  percentage: number
  label?: string | null
  ticketNumber?: string
  drawName?: string
}

function extractPartNumber(label?: string | null): number | null {
  if (!label) return null
  const match = /parte\s*(\d+)/i.exec(label)
  return match ? Number(match[1]) : null
}

/**
 * Ordena un lote de invitaciones por número de parte (Parte 2, Parte 3...) o etiqueta.
 */
export function sortCreatedInvitations<T extends { label?: string | null; short_code?: string }>(
  invites: T[]
): T[] {
  return [...invites].sort((a, b) => {
    const partA = extractPartNumber(a.label)
    const partB = extractPartNumber(b.label)
    if (partA !== null && partB !== null && partA !== partB) {
      return partA - partB
    }
    if (partA !== null && partB === null) return -1
    if (partA === null && partB !== null) return 1
    return String(a.label || a.short_code || '').localeCompare(
      String(b.label || b.short_code || '')
    )
  })
}

/**
 * Devuelve el índice de la siguiente invitación pendiente de compartir tras marcar la actual,
 * buscando primero hacia adelante y luego desde el principio. Devuelve null si todas están compartidas.
 */
export function findNextPendingInviteIndex(
  invites: Pick<ShareableInviteItem, 'id'>[],
  sharedIds: ReadonlySet<string>,
  currentIndex: number
): number | null {
  if (invites.length <= 1) return null

  for (let i = currentIndex + 1; i < invites.length; i += 1) {
    if (!sharedIds.has(invites[i].id)) return i
  }
  for (let i = 0; i < currentIndex; i += 1) {
    if (!sharedIds.has(invites[i].id)) return i
  }
  return null
}

/**
 * v1.38.0: siguiente invitación que todavía se puede enviar en el paso a paso de compartir.
 * Se saltan las ya enviadas y las que ya no están pendientes (reclamadas con el QR, rechazadas
 * o eliminadas), para no mandar nunca por WhatsApp una invitación que ya no sirve.
 * Devuelve null si no queda ninguna.
 */
export function findNextSendableInviteIndex(
  invites: Pick<ShareableInviteItem, 'id'>[],
  sharedIds: ReadonlySet<string>,
  unavailableIds: ReadonlySet<string>,
  currentIndex: number
): number | null {
  const isSendable = (i: number) => !sharedIds.has(invites[i].id) && !unavailableIds.has(invites[i].id)
  for (let i = currentIndex + 1; i < invites.length; i += 1) {
    if (isSendable(i)) return i
  }
  for (let i = 0; i <= Math.min(currentIndex, invites.length - 1); i += 1) {
    if (isSendable(i)) return i
  }
  return null
}

/** Progreso del paso a paso: cuántas invitaciones están ya resueltas (enviadas o reclamadas). */
export function computeShareGuideProgress(
  invites: Pick<ShareableInviteItem, 'id'>[],
  sharedIds: ReadonlySet<string>,
  unavailableIds: ReadonlySet<string>
): { done: number; total: number; percent: number; allDone: boolean } {
  const total = invites.length
  const done = invites.filter((item) => sharedIds.has(item.id) || unavailableIds.has(item.id)).length
  return {
    done,
    total,
    percent: total > 0 ? Math.round((done / total) * 100) : 0,
    allDone: total > 0 && done === total,
  }
}

/** Ids del lote que ya no están pendientes según la última carga de invitaciones. */
export function resolveUnavailableInviteIds(
  batch: Pick<ShareableInviteItem, 'id'>[],
  loadedInvites: { id: string; status: string | null }[]
): string[] {
  const statusById = new Map(loadedInvites.map((inv) => [inv.id, inv.status]))
  return batch
    .filter((item) => {
      const status = statusById.get(item.id)
      return status !== undefined && status !== 'PENDIENTE'
    })
    .map((item) => item.id)
}

/**
 * v1.39.0: lado del QR para que quepa entero en el modal de compartir sin desplazarse.
 * `viewportHeight` es la altura visible; `fixedHeight` suma cabecera, guía, pie y márgenes.
 * El QR se encoge hasta `min` y nunca pasa de `max` (180 px, el tamaño de siempre).
 */
export function computeShareQrSize(params: {
  viewportHeight: number
  fixedHeight: number
  maxModalRatio?: number
  min?: number
  max?: number
}): number {
  const { viewportHeight, fixedHeight, maxModalRatio = 0.9, min = 112, max = 180 } = params
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return max
  const available = Math.floor(viewportHeight * maxModalRatio - Math.max(0, fixedHeight || 0))
  return Math.max(min, Math.min(max, available))
}
