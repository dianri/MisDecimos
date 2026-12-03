import { useCallback, useEffect, useRef, useState } from 'react'
import type React from 'react'
import { detectHorizontalSwipeLock, resolveSwipeRelease } from '../lib/swipeCardState'

/**
 * Gesto de deslizar una tarjeta (décimos y participaciones), compartido y robusto:
 * - Escucha en fase de captura: funciona aunque el dedo empiece sobre un botón de la tarjeta
 *   (escudo, compartir, comprobar premio…) y aunque ese botón detenga la propagación.
 * - Guarda la posición en una ref: al soltar no se usa el valor de un render atrasado
 *   (en móvil, un gesto rápido terminaba cerrando la tarjeta).
 * - Tiene en cuenta la velocidad: un gesto corto y rápido también abre o cierra.
 * - Tras un arrastre, anula el clic que el navegador envía al soltar.
 */
export interface UseSwipeGestureOptions {
  /** Desplazamiento mínimo (negativo: acción a la derecha) y máximo (positivo: acción a la izquierda). */
  minOffset: number
  maxOffset: number
  isOpen: boolean
  /** Se llama al soltar con la posición final (0 = cerrada). */
  onSettle: (offset: number) => void
}

interface Sample {
  x: number
  t: number
}

export function useSwipeGesture({ minOffset, maxOffset, isOpen, onSettle }: UseSwipeGestureOptions) {
  const [offset, setOffsetState] = useState(0)
  const [isDragging, setIsDragging] = useState(false)

  const offsetRef = useRef(0)
  const activeRef = useRef(false)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const baseRef = useRef(0)
  const lockRef = useRef<'horizontal' | 'vertical' | 'undecided'>('undecided')
  const samplesRef = useRef<Sample[]>([])
  const suppressClickRef = useRef(false)

  const setOffset = useCallback((value: number) => {
    offsetRef.current = value
    setOffsetState(value)
  }, [])

  // Otra tarjeta se ha abierto o el padre la ha cerrado
  useEffect(() => {
    if (!isOpen && !activeRef.current && offsetRef.current !== 0) setOffset(0)
  }, [isOpen, setOffset])

  const start = (x: number, y: number) => {
    activeRef.current = true
    startXRef.current = x
    startYRef.current = y
    baseRef.current = offsetRef.current
    lockRef.current = 'undecided'
    samplesRef.current = [{ x, t: performance.now() }]
    suppressClickRef.current = false
  }

  const move = (x: number, y: number) => {
    if (!activeRef.current) return
    const dx = x - startXRef.current
    if (lockRef.current === 'undecided') {
      lockRef.current = detectHorizontalSwipeLock(dx, y - startYRef.current)
      if (lockRef.current === 'vertical') {
        activeRef.current = false
        return
      }
    }
    if (lockRef.current !== 'horizontal') return
    if (!isDragging) setIsDragging(true)
    suppressClickRef.current = true
    const samples = samplesRef.current
    samples.push({ x, t: performance.now() })
    if (samples.length > 5) samples.shift()
    setOffset(Math.max(minOffset, Math.min(maxOffset, baseRef.current + dx)))
  }

  const end = () => {
    if (!activeRef.current) return
    activeRef.current = false
    if (lockRef.current !== 'horizontal') {
      setIsDragging(false)
      return
    }
    const samples = samplesRef.current
    const first = samples[0]
    const last = samples[samples.length - 1]
    const dt = last && first ? last.t - first.t : 0
    const velocity = dt > 0 ? (last.x - first.x) / dt : 0
    const settled = resolveSwipeRelease({
      offset: offsetRef.current,
      velocity,
      minOffset,
      maxOffset,
      baseOffset: baseRef.current,
    })
    setIsDragging(false)
    setOffset(settled)
    onSettle(settled)
  }

  const handlers = {
    onTouchStartCapture: (e: React.TouchEvent) => {
      const t = e.touches[0]
      if (t && e.touches.length === 1) start(t.clientX, t.clientY)
    },
    onTouchMoveCapture: (e: React.TouchEvent) => {
      const t = e.touches[0]
      if (t) move(t.clientX, t.clientY)
    },
    onTouchEndCapture: end,
    onTouchCancelCapture: end,
    onPointerDownCapture: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button === 0) start(e.clientX, e.clientY)
    },
    onPointerMoveCapture: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.buttons === 1) move(e.clientX, e.clientY)
    },
    onPointerUpCapture: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') end()
    },
    // El clic que llega al soltar tras arrastrar no debe navegar ni pulsar botones internos
    onClickCapture: (e: React.MouseEvent) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false
        e.preventDefault()
        e.stopPropagation()
      }
    },
  }

  return { offset, setOffset, isDragging, handlers }
}
