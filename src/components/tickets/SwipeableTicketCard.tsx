import React, { useEffect } from 'react'
import { Archive, ArchiveRestore, Trash2, LogOut, Pencil } from 'lucide-react'
import {
  SWIPE_ACTION_WIDTH,
  SWIPE_REVEAL_THRESHOLD_PX,
  resolveCardTapWithSwipe,
  type SwipeSide,
} from '../../lib/swipeCardState'
import { buildSwipeHintSteps, SWIPE_HINT_TRANSITION_MS } from '../../lib/swipeHint'
import { useSwipeGesture } from '../../hooks/useSwipeGesture'
import { useReliableTap } from '../../hooks/useReliableTap'

/**
 * La capa de color se extiende por debajo de la tarjeta para que las esquinas redondeadas
 * de la tarjeta no dejen huecos claros entre el décimo y el botón (v1.34.0).
 */
const SWIPE_UNDERLAP_PX = 22

export interface SwipeableTicketCardProps {
  ticketId: string
  isArchived?: boolean
  allowDelete?: boolean
  rightActionMode?: 'delete' | 'renounce'
  openSwipeTicketId: string | null
  onSwipeOpenChange: (ticketId: string | null, side: SwipeSide) => void
  onArchiveClick: (ticketId: string) => void
  onDeleteClick: (ticketId: string) => void
  onRenounceClick?: (ticketId: string) => void
  /** v1.38.0: el hueco de Eliminar se divide en Eliminar (arriba) y Editar (abajo). */
  allowEdit?: boolean
  onEditClick?: (ticketId: string) => void
  onCardClick: (ticketId: string) => void
  /** Pista única: la tarjeta se mueve sola a ambos lados (v1.34.0). */
  playSwipeHint?: boolean
  children: React.ReactNode
}

export const SwipeableTicketCard: React.FC<SwipeableTicketCardProps> = ({
  ticketId,
  isArchived = false,
  allowDelete = true,
  rightActionMode = 'delete',
  openSwipeTicketId,
  onSwipeOpenChange,
  onArchiveClick,
  onDeleteClick,
  onRenounceClick,
  allowEdit = false,
  onEditClick,
  onCardClick,
  playSwipeHint = false,
  children,
}) => {
  const isOpen = openSwipeTicketId === ticketId
  const hasRightAction = allowDelete || rightActionMode === 'renounce'
  const { offset: dragOffset, setOffset: setDragOffset, isDragging, handlers } = useSwipeGesture({
    minOffset: hasRightAction ? -SWIPE_ACTION_WIDTH : 0,
    maxOffset: SWIPE_ACTION_WIDTH,
    isOpen,
    onSettle: (settled) => {
      const side: SwipeSide = settled > 0 ? 'left' : settled < 0 ? 'right' : null
      onSwipeOpenChange(side ? ticketId : null, side)
    },
  })

  // Botones revelados: responden al primer toque aunque llegue justo después de deslizar
  const archiveTap = useReliableTap(() => {
    setDragOffset(0)
    onSwipeOpenChange(null, null)
    onArchiveClick(ticketId)
  })
  const rightActionTap = useReliableTap(() => {
    setDragOffset(0)
    onSwipeOpenChange(null, null)
    if (rightActionMode === 'renounce') {
      onRenounceClick?.(ticketId)
    } else {
      onDeleteClick(ticketId)
    }
  })

  const editTap = useReliableTap(() => {
    setDragOffset(0)
    onSwipeOpenChange(null, null)
    onEditClick?.(ticketId)
  })
  const showEditAction = allowEdit && rightActionMode === 'delete' && Boolean(onEditClick)

  // Pista de deslizamiento: derecha, centro, izquierda, centro. Un toque la cancela.
  useEffect(() => {
    if (!playSwipeHint) return
    const timers: number[] = []
    let elapsed = 250
    for (const [offset, wait] of buildSwipeHintSteps(hasRightAction)) {
      timers.push(window.setTimeout(() => setDragOffset(offset), elapsed))
      elapsed += wait
    }
    const cancel = () => {
      timers.forEach((t) => window.clearTimeout(t))
      setDragOffset(0)
    }
    window.addEventListener('pointerdown', cancel, { once: true, capture: true })
    return () => {
      timers.forEach((t) => window.clearTimeout(t))
      window.removeEventListener('pointerdown', cancel, { capture: true })
    }
  }, [playSwipeHint, hasRightAction, setDragOffset])

  // Las capas de acción (verde a la izquierda, roja a la derecha) solo existen mientras se desliza
  // de verdad o la tarjeta está abierta; con la tarjeta en reposo no se pintan.
  const showLeftAction = dragOffset > SWIPE_REVEAL_THRESHOLD_PX
  const showRightAction = hasRightAction && dragOffset < -SWIPE_REVEAL_THRESHOLD_PX

  const handleWrapperClick = (e: React.MouseEvent) => {
    // Si el clic proviene de un botón, enlace o elemento marcado para no navegar, abortar
    const targetEl = e.target as HTMLElement | null
    if (targetEl?.closest('button, a, [data-no-card-nav="true"]')) {
      return
    }

    // Si esta tarjeta está abierta en swipe, al pulsarla se cierra sin navegar
    const tap = resolveCardTapWithSwipe(ticketId, openSwipeTicketId)
    if (tap.action === 'close_swipe') {
      e.stopPropagation()
      setDragOffset(0)
      onSwipeOpenChange(null, null)
      return
    }

    onCardClick(ticketId)
  }

  return (
    <div
      data-ticket-id={ticketId}
      className="relative rounded-[22px] overflow-hidden select-none touch-pan-y"
    >
      {/* Fondo izquierdo: botón Archivar / Desarchivar (revelado al deslizar hacia la derecha) */}
      {showLeftAction && (
      <div
        className="absolute inset-y-0 left-0 flex items-center justify-start bg-[#3A5245]"
        style={{ width: `${SWIPE_ACTION_WIDTH + SWIPE_UNDERLAP_PX}px` }}
      >
        <button
          type="button"
          style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
          {...archiveTap}
          aria-label={isArchived ? 'Desarchivar décimo' : 'Archivar décimo'}
          className="h-full flex flex-col items-center justify-center gap-1 bg-[#3A5245] hover:bg-[#2F4338] text-white font-semibold text-[11px] active:scale-95 transition"
        >
          {isArchived ? (
            <ArchiveRestore className="w-5 h-5" />
          ) : (
            <Archive className="w-5 h-5" />
          )}
          <span>{isArchived ? 'Restaurar' : 'Archivar'}</span>
        </button>
      </div>
      )}

      {/* Fondo derecho: botón Eliminar (propietario) o Renunciar (participación); con Editar
          debajo cuando el décimo aún se puede editar (v1.38.0) */}
      {showRightAction && showEditAction && (
        <div
          className="absolute inset-y-0 right-0 flex flex-col items-end"
          style={{
            width: `${SWIPE_ACTION_WIDTH + SWIPE_UNDERLAP_PX}px`,
            background: 'linear-gradient(to bottom, #D04848 50%, #C5A880 50%)',
          }}
        >
          <button
            type="button"
            style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
            {...rightActionTap}
            aria-label="Eliminar décimo"
            className="flex-1 min-h-0 flex flex-col items-center justify-center gap-0.5 bg-[#D04848] hover:bg-[#B83B3B] text-white font-semibold text-[11px] active:scale-95 transition cursor-pointer"
          >
            <Trash2 className="w-4.5 h-4.5" />
            <span>Eliminar</span>
          </button>
          <button
            type="button"
            style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
            {...editTap}
            aria-label="Editar décimo"
            className="flex-1 min-h-0 flex flex-col items-center justify-center gap-0.5 bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] font-semibold text-[11px] active:scale-95 transition cursor-pointer"
          >
            <Pencil className="w-4.5 h-4.5" />
            <span>Editar</span>
          </button>
        </div>
      )}
      {showRightAction && !showEditAction && (
        <div
          className="absolute inset-y-0 right-0 flex items-center justify-end bg-[#D04848]"
          style={{ width: `${SWIPE_ACTION_WIDTH + SWIPE_UNDERLAP_PX}px` }}
        >
          <button
            type="button"
            style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
            {...rightActionTap}
            aria-label={rightActionMode === 'renounce' ? 'Renunciar a participación' : 'Eliminar décimo'}
            className="h-full flex flex-col items-center justify-center gap-1 bg-[#D04848] hover:bg-[#B83B3B] text-white font-semibold text-[11px] active:scale-95 transition cursor-pointer"
          >
            {rightActionMode === 'renounce' ? (
              <>
                <LogOut className="w-5 h-5" />
                <span>Renunciar</span>
              </>
            ) : (
              <>
                <Trash2 className="w-5 h-5" />
                <span>Eliminar</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Contenido deslizable de la tarjeta */}
      <div
        {...handlers}
        onClick={handleWrapperClick}
        style={{
          transform: `translate3d(${dragOffset}px, 0, 0)`,
          transition: isDragging
            ? 'none'
            : playSwipeHint
            ? `transform ${SWIPE_HINT_TRANSITION_MS}ms cubic-bezier(0.45, 0, 0.55, 1)`
            : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className="relative z-10"
      >
        {children}
      </div>
    </div>
  )
}
