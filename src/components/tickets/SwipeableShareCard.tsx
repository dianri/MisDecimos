import React, { useRef, useEffect } from 'react'
import { LogOut } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { SWIPE_ACTION_WIDTH } from '../../lib/swipeCardState'
import { useReliableTap } from '../../hooks/useReliableTap'
import { useSwipeGesture } from '../../hooks/useSwipeGesture'

// v1.37.1: el rojo pasa por debajo de las esquinas redondeadas para que no asome
// ninguna franja clara ni sombra en el lateral al deslizar la tarjeta del partícipe.
export const SHARE_SWIPE_UNDERLAP_PX = 22

export interface SwipeableShareCardProps {
  shareId: string
  actionLabel: string | null
  openSwipeShareId: string | null
  onSwipeOpenChange: (shareId: string | null) => void
  onActionClick: (shareId: string) => void
  isActionDisabled?: boolean
  /** v1.39.0: color de la acción («danger» rojo, «gold» dorado) e icono. */
  actionTone?: 'danger' | 'gold'
  actionIcon?: LucideIcon
  children: React.ReactNode
}

export const SwipeableShareCard: React.FC<SwipeableShareCardProps> = ({
  shareId,
  actionLabel,
  openSwipeShareId,
  onSwipeOpenChange,
  onActionClick,
  isActionDisabled = false,
  actionTone = 'danger',
  actionIcon: ActionIcon = LogOut,
  children,
}) => {
  const toneBg = actionTone === 'gold' ? 'bg-[#C5A880]' : 'bg-[#D04848]'
  const toneButton =
    actionTone === 'gold'
      ? 'bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F]'
      : 'bg-[#D04848] hover:bg-[#B83B3B] text-white'
  const isEnabled = Boolean(actionLabel)
  const isOpen = openSwipeShareId === shareId
  const wrapperRef = useRef<HTMLDivElement>(null)
  const { offset: dragOffset, setOffset: setDragOffset, handlers, isDragging } = useSwipeGesture({
    minOffset: -SWIPE_ACTION_WIDTH,
    maxOffset: 0,
    isOpen,
    onSettle: (settled) => onSwipeOpenChange(settled < 0 ? shareId : null),
  })

  // Botón revelado: responde al primer toque aunque llegue justo después de deslizar
  const actionTap = useReliableTap(() => {
    setDragOffset(0)
    onSwipeOpenChange(null)
    onActionClick(shareId)
  }, isActionDisabled)

  // Cerrar al tocar fuera de la tarjeta abierta
  useEffect(() => {
    if (!isOpen) return
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setDragOffset(0)
        onSwipeOpenChange(null)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
    }
  }, [isOpen, onSwipeOpenChange, setDragOffset])

  if (!isEnabled) {
    return <>{children}</>
  }

  const handleWrapperClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement | null)?.closest('button, a, [data-no-card-nav="true"]')) {
      return
    }
    if (isOpen) {
      e.stopPropagation()
      setDragOffset(0)
      onSwipeOpenChange(null)
    }
  }

  return (
    <div
      ref={wrapperRef}
      className="relative rounded-[22px] overflow-hidden select-none touch-pan-y"
    >
      {/* Fondo derecho: acción en Rojo Coral (#D04848) revelada al deslizar a la izquierda */}
      <div
        className={`absolute inset-y-0 right-0 flex items-center justify-end ${toneBg} transition-opacity ${
          dragOffset < 0 ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
        style={{ width: `${SWIPE_ACTION_WIDTH + SHARE_SWIPE_UNDERLAP_PX}px` }}
      >
        <button
          style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
          type="button"
          disabled={isActionDisabled}
          {...actionTap}
          aria-label={actionLabel || 'Renunciar'}
          className={`h-full flex flex-col items-center justify-center gap-1 px-1.5 ${toneButton} font-semibold text-[11px] leading-tight text-center active:scale-95 transition disabled:opacity-50 cursor-pointer`}
        >
          <ActionIcon className="w-4.5 h-4.5 shrink-0" />
          <span>{actionLabel}</span>
        </button>
      </div>

      {/* Contenido deslizable de la tarjeta */}
      <div
        {...handlers}
        onClick={handleWrapperClick}
        style={{
          transform: `translate3d(${dragOffset}px, 0, 0)`,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative z-10"
      >
        {children}
      </div>
    </div>
  )
}
