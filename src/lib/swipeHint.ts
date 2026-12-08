/**
 * Pista única de deslizamiento (v1.34.0): la primera vez que el usuario ve la lista con
 * décimos o participaciones, la primera tarjeta se mueve sola a ambos lados para enseñar
 * los botones ocultos, junto a un aviso breve. Se recuerda por dispositivo.
 */
export const SWIPE_HINT_STORAGE_KEY = 'misdecimos_swipe_hint_seen'
export const SWIPE_HINT_TEXT = 'Desliza las tarjetas a los lados para ver más opciones'
import { SWIPE_ACTION_WIDTH } from './swipeCardState.ts'

/** Cuánto se asoma cada botón durante la pista (px): el botón entero. */
export const SWIPE_HINT_NUDGE_PX = SWIPE_ACTION_WIDTH
/** Duración total del aviso de texto (ms). Más largo desde v1.37.0 (la pista va más despacio). */
export const SWIPE_HINT_TEXT_MS = 7000
/** Duración de cada movimiento de la tarjeta durante la pista (ms); al deslizar con el dedo son 220 ms. */
export const SWIPE_HINT_TRANSITION_MS = 650

/**
 * Secuencia de desplazamientos [offset px, espera ms]: derecha, centro, izquierda, centro.
 * Desde v1.37.0 es más lenta (~5 s): cada botón se queda a la vista algo más de un segundo.
 */
export function buildSwipeHintSteps(hasRightAction: boolean): Array<[number, number]> {
  const steps: Array<[number, number]> = [
    [SWIPE_HINT_NUDGE_PX, 1400],
    [0, 1000],
  ]
  if (hasRightAction) steps.push([-SWIPE_HINT_NUDGE_PX, 1400], [0, 1000])
  return steps
}

export interface SwipeHintContext {
  alreadySeen: boolean
  cardCount: number
  isLoading: boolean
  isModalOpen: boolean
}

export function shouldShowSwipeHint(ctx: SwipeHintContext): boolean {
  return !ctx.alreadySeen && !ctx.isLoading && !ctx.isModalOpen && ctx.cardCount > 0
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function hasSeenSwipeHint(storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return true // sin almacenamiento no se repetiría nunca: mejor no mostrarla
  try {
    return storage.getItem(SWIPE_HINT_STORAGE_KEY) === '1'
  } catch {
    return true
  }
}

export function markSwipeHintSeen(storage: StorageLike | null = defaultStorage()): void {
  try {
    storage?.setItem(SWIPE_HINT_STORAGE_KEY, '1')
  } catch {
    /* almacenamiento no disponible */
  }
}

export function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}
