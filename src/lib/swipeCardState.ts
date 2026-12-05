export type SwipeSide = 'left' | 'right' | null
export type SwipeRightActionMode = 'delete' | 'renounce'

export const SWIPE_ACTION_WIDTH = 84

/** Desplazamiento mínimo (px) para mostrar las capas de acción al deslizar una tarjeta. */
export const SWIPE_REVEAL_THRESHOLD_PX = 4
export const SWIPE_OPEN_THRESHOLD = 42

/**
 * Determina la acción revelada al deslizar hacia la izquierda:
 * - Propietario (DÉCIMO): 'delete' (Eliminar)
 * - Cotitular (PARTICIPACIÓN): 'renounce' (Renunciar)
 */
export function resolveSwipeRightAction(isOwner: boolean): SwipeRightActionMode {
  return isOwner ? 'delete' : 'renounce'
}

/**
 * Calcula el desplazamiento horizontal limitado (clamped) durante el arrastre táctil.
 * - dx > 0: desliza hacia la derecha (revela Archivar a la izquierda)
 * - dx < 0: desliza hacia la izquierda (revela Eliminar a la derecha, solo si allowDelete)
 */
export function clampSwipeOffset(
  dx: number,
  baseOffset: number = 0,
  allowDelete: boolean = true
): number {
  const raw = baseOffset + dx
  const minOffset = allowDelete ? -SWIPE_ACTION_WIDTH : 0
  return Math.max(minOffset, Math.min(SWIPE_ACTION_WIDTH, raw))
}

/**
 * Determina el estado final (abierto a izquierda, derecha o cerrado) al soltar el dedo.
 */
export function resolveSwipeSnap(
  offsetX: number,
  allowDelete: boolean = true
): {
  side: SwipeSide
  snappedOffset: number
} {
  if (offsetX >= SWIPE_OPEN_THRESHOLD) {
    return { side: 'left', snappedOffset: SWIPE_ACTION_WIDTH }
  }
  if (allowDelete && offsetX <= -SWIPE_OPEN_THRESHOLD) {
    return { side: 'right', snappedOffset: -SWIPE_ACTION_WIDTH }
  }
  return { side: null, snappedOffset: 0 }
}

/**
 * Determina si un gesto inicial debe bloquearse como horizontal o dejarse pasar al scroll vertical.
 */
export function detectHorizontalSwipeLock(
  dx: number,
  dy: number,
  minDistance: number = 8
): 'horizontal' | 'vertical' | 'undecided' {
  const absX = Math.abs(dx)
  const absY = Math.abs(dy)

  if (absX < minDistance && absY < minDistance) {
    return 'undecided'
  }
  // Un gesto algo diagonal sigue contando como deslizamiento (antes exigía 1,2 veces más horizontal)
  if (absX > absY) {
    return 'horizontal'
  }
  return 'vertical'
}

/** Proyección del movimiento al soltar: un gesto rápido abre o cierra aunque sea corto. */
export const SWIPE_FLING_PROJECTION_MS = 160

/**
 * Posición final al soltar el dedo: la más cercana (cerrada, acción izquierda o acción
 * derecha) a la posición proyectada con la velocidad del gesto (px/ms, positiva a la derecha).
 * minOffset < 0 si hay acción a la derecha (Eliminar/Renunciar); maxOffset > 0 si la hay a la
 * izquierda (Archivar).
 */
export function resolveSwipeRelease(input: {
  offset: number
  velocity: number
  minOffset: number
  maxOffset: number
  /** Posición al empezar el gesto: si ya estaba abierta, solo puede quedar abierta o cerrarse. */
  baseOffset?: number
}): number {
  const v = Number.isFinite(input.velocity) ? Math.max(-3, Math.min(3, input.velocity)) : 0
  const projected = input.offset + v * SWIPE_FLING_PROJECTION_MS
  const base = input.baseOffset ?? 0
  const targets = [0]
  if (input.minOffset < 0 && base <= 0) targets.push(input.minOffset)
  if (input.maxOffset > 0 && base >= 0) targets.push(input.maxOffset)
  return targets.reduce((best, t) => (Math.abs(t - projected) < Math.abs(best - projected) ? t : best), 0)
}

/**
 * Resuelve si el clic sobre una tarjeta debe navegar al detalle o cerrar el swipe abierto.
 */
export function resolveCardTapWithSwipe(
  ticketId: string,
  openSwipeTicketId: string | null
): { action: 'close_swipe' | 'navigate' } {
  if (openSwipeTicketId === ticketId) {
    return { action: 'close_swipe' }
  }
  return { action: 'navigate' }
}

/**
 * Resuelve la transición de modales al pulsar "Tengo un código" dentro del escáner unificado.
 */
export function resolveScannerHaveCodeTransition(): {
  closeScanner: boolean
  openClaimModal: boolean
  resetClaimCode: boolean
} {
  return {
    closeScanner: true,
    openClaimModal: true,
    resetClaimCode: true,
  }
}

/** Distancia máxima (px) que puede moverse el dedo para que cuente como toque. */
export const TAP_MAX_MOVE_PX = 10
/** Tras ejecutar la acción al levantar el dedo, se ignora el clic que llegue en este margen. */
export const TAP_CLICK_DEDUP_MS = 700

/**
 * ¿Levantar el dedo cierra un toque sobre el mismo botón? Se usa en los botones que revela el
 * deslizamiento: justo después del gesto el navegador puede no enviar el «click» (lo trata como
 * el final del gesto), así que la acción se ejecuta al levantar el dedo.
 */
export function isTapRelease(
  down: { pointerId: number; x: number; y: number } | null,
  up: { pointerId: number; x: number; y: number },
  maxMove: number = TAP_MAX_MOVE_PX
): boolean {
  if (!down || down.pointerId !== up.pointerId) return false
  return Math.hypot(up.x - down.x, up.y - down.y) <= maxMove
}
