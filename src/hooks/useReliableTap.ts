import { useRef } from 'react'
import type React from 'react'
import { isTapRelease, TAP_CLICK_DEDUP_MS } from '../lib/swipeCardState'

/**
 * Botón que responde al primer toque aunque llegue justo después de deslizar la tarjeta.
 * En móvil, un toque poco después del gesto llega al botón (pointerdown/pointerup) pero el
 * navegador no genera el «click»: la acción se ejecuta al levantar el dedo y el clic que
 * llegue después se ignora. El teclado y el ratón siguen funcionando con el clic normal.
 */
export function useReliableTap(action: () => void, disabled = false) {
  const downRef = useRef<{ pointerId: number; x: number; y: number } | null>(null)
  const firedAtRef = useRef(0)

  return {
    onPointerDown: (e: React.PointerEvent) => {
      downRef.current =
        e.pointerType === 'mouse' ? null : { pointerId: e.pointerId, x: e.clientX, y: e.clientY }
    },
    onPointerUp: (e: React.PointerEvent) => {
      const down = downRef.current
      downRef.current = null
      if (disabled || e.pointerType === 'mouse') return
      if (!isTapRelease(down, { pointerId: e.pointerId, x: e.clientX, y: e.clientY })) return
      e.stopPropagation()
      firedAtRef.current = performance.now()
      action()
    },
    onPointerCancel: () => {
      downRef.current = null
    },
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation()
      if (disabled) return
      if (performance.now() - firedAtRef.current < TAP_CLICK_DEDUP_MS) return
      action()
    },
  }
}
