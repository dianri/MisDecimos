import React, { useState, useEffect } from 'react'
import { normalizeDecimoCount } from '../../lib/decimoCount'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import { safeImageUrl } from '../../lib/sanitize'
import type { Database } from '../../types/database.types'
import { CreateParticipationSheet } from './CreateParticipationSheet'
import { ShareInviteModal } from './ShareInviteModal'
import { SwipeableShareCard } from './SwipeableShareCard'
import { ConfirmActionModal } from '../common/ConfirmActionModal'
import { DeleteInviteChoiceModal } from './DeleteInviteChoiceModal'
import {
  buildDeleteInviteOptions,
  regeneratedInviteNote,
  visibleOwnerPercent,
  needsEqualization,
  type DeleteInviteMode,
} from '../../lib/sharingRules'
import {
  buildCancelAllInvitesConfirmConfig,
  buildConfirmPrizePayoutConfirmConfig,
  buildRequestWaiverConfirmConfig,
  buildWaiverResponseConfirmConfig,
  buildSignedWaiverConfirmConfig,
  buildEqualizeSharesConfirmConfig,
  type ConfirmDialogConfig,
} from '../../lib/confirmDialogs'
import {
  resolveParticipantShareSwipeAction,
  getShareSwipeActionLabel,
} from '../../lib/ownershipShareSwipe'
import {
  RefreshCw,
  Share2,
  Trash2,
  MoreVertical,
  AlertTriangle,
  Check,
  X,
  UserPlus,
  Loader2,
  ShieldCheck,
  Clock,
  LogOut,
  BadgeCheck,
  CheckCircle2,
  Pencil,
  Scale,
} from 'lucide-react'
import {
  requestPrizePayoutConfirmation,
  confirmPrizePayoutReceived,
} from '../../services/prizeService'
import { extractSupabaseErrorMessage } from '../../lib/legalAuditHelper'

import { computeDisplayShares, participantShareCents, type ShareSlice } from '../../lib/shareAmountAllocation'

// Importe base del décimo usado en el reparto (20 €)
const TICKET_BASE_CENTS_PER_DECIMO = 2000

export type OwnershipShare = Database['public']['Tables']['ownership_shares']['Row'] & {
  profiles?: {
    id: string
    display_name: string | null
    avatar_url: string | null
    email: string | null
  } | null
  /** v1.42.0: dónde está guardada la nota privada del propietario que se ve (solo propietario). */
  owner_note_source?: OwnerNoteSource | null
}

export type PendingInvite = Database['public']['Tables']['pending_invites']['Row'] & {
  owner_note_source?: OwnerNoteSource | null
}

interface OwnershipBreakdownCardProps {
  ticketId: string
  ticketNumber: string
  drawName: string
  ticketStatus: string
  prizeAmountCents?: number
  /** Décimos del mismo número registrados juntos (1-10). */
  decimoCount?: number
  /** Importe total del registro (20 € × décimos). */
  ticketPrice?: number
  isOwner: boolean
  shares: OwnershipShare[]
  pendingInvites: PendingInvite[]
  onRefresh: () => Promise<void>
  onRenounced?: () => void
  autoOpenCreateShare?: boolean
  onAutoOpenHandled?: () => void
  onOpenShareModal?: (invitations: ShareableInviteItem[]) => void
  hasDigitalSignatureForCurrentUser?: boolean
  isCertifiedTicket?: boolean
  onRequireDigitalRenounce?: () => void
  onOwnerCardTap?: () => void
  onMarkShareAsSent?: (inviteId: string, sharedAt: string) => void
  /** El propietario ha firmado (custodia certificada o firma manuscrita). */
  ownerSigned?: boolean
  /** Participaciones con firma vigente (manuscrita o certificado digital). */
  signedShareIds?: ReadonlySet<string>
  /** v1.35.0: el décimo ya se ha comprobado (premiado o no) y no se puede compartir. */
  sharingClosed?: boolean
}

import {
  computeSolidDonutArcs,
  participantColor,
  DONUT_RADIUS,
  DONUT_STROKE_WIDTH,
} from '../../lib/ownershipSegments'
import { shouldShowCreateParticipationButton } from '../../lib/cardQuickActions'
import type { ShareableInviteItem } from '../../lib/shareBatchHelper'
import { shouldAutoCloseShareModal } from '../../lib/shareRealtimeHelper'
import {
  getShareBadgeState,
  getShareDisplayName,
  sortSharesDeterministically,
  type OwnerNoteSource,
} from '../../lib/shareDisplayHelper'
import { sanitizeText } from '../../lib/sanitize'

/** «40 %», «33,34 %»: porcentaje en formato español sin decimales sobrantes. */
function formatSharePercent(pct: number): string {
  const n = Number(pct) || 0
  return `${n.toLocaleString('es-ES', { maximumFractionDigits: 2 })}\u00a0%`
}

export const OwnershipBreakdownCard: React.FC<OwnershipBreakdownCardProps> = ({
  ticketId,
  ticketNumber,
  drawName,
  ticketStatus,
  prizeAmountCents = 0,
  decimoCount = 1,
  ticketPrice,
  isOwner,
  shares,
  pendingInvites,
  onRefresh,
  onRenounced,
  autoOpenCreateShare = false,
  onAutoOpenHandled,
  onOpenShareModal,
  hasDigitalSignatureForCurrentUser = false,
  isCertifiedTicket = false,
  onRequireDigitalRenounce,
  onOwnerCardTap,
  onMarkShareAsSent,
  ownerSigned = false,
  signedShareIds,
  sharingClosed = false,
}) => {
  const { user } = useAuth()
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Modales
  const [showCreateSheet, setShowCreateSheet] = useState(false)
  const [activeShareInvite, setActiveShareInvite] = useState<PendingInvite | null>(null)
  const [activeShareBatch, setActiveShareBatch] = useState<ShareableInviteItem[]>([])
  const [confirmState, setConfirmState] = useState<
    (ConfirmDialogConfig & { onConfirm: () => Promise<void> }) | null
  >(null)
  const [isConfirmLoading, setIsConfirmLoading] = useState(false)
  const [activeMenu, setActiveMenu] = useState<{
    shareId: string
    top: number
    right: number
    openUpward: boolean
    isResend: boolean
  } | null>(null)
  const [openSwipeShareId, setOpenSwipeShareId] = useState<string | null>(null)
  const [renouncingShare, setRenouncingShare] = useState<OwnershipShare | null>(null)
  const [isRenouncing, setIsRenouncing] = useState(false)
  const [editingAlias, setEditingAlias] = useState<{
    table: 'pending_invites' | 'ownership_shares'
    id: string
    /** Nota que se edita (v1.42.0): la propia o la heredada de la invitación aceptada. */
    target: OwnerNoteSource
    value: string
    placeholder: string
    hasCustomLabel: boolean
  } | null>(null)
  const [isSavingAlias, setIsSavingAlias] = useState(false)
  const [deletingInvite, setDeletingInvite] = useState<{ invite: PendingInvite; name: string } | null>(null)
  const [deleteLoadingMode, setDeleteLoadingMode] = useState<DeleteInviteMode | null>(null)

  const handleSaveAlias = async () => {
    if (!editingAlias || isSavingAlias) return
    const trimmed = editingAlias.value.trim()
    if (!editingAlias.hasCustomLabel && !trimmed) {
      setEditingAlias(null)
      return
    }
    setIsSavingAlias(true)
    try {
      // v1.42.0: nota privada del propietario (share_owner_notes), nunca en la participación
      const note = sanitizeText(trimmed).slice(0, 80).trim()
      const { target } = editingAlias
      const { error } = note
        ? await supabase
            .from('share_owner_notes')
            .upsert(
              { ticket_id: ticketId, target_type: target.type, target_id: target.id, note },
              { onConflict: 'target_type,target_id' }
            )
        : await supabase
            .from('share_owner_notes')
            .delete()
            .eq('target_type', target.type)
            .eq('target_id', target.id)
      if (error) throw error
      setEditingAlias(null)
      await onRefresh()
    } catch (err) {
      console.error('Error guardando alias de participación:', err)
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar el nombre.',
      })
    } finally {
      setIsSavingAlias(false)
    }
  }

  // Integración con botón Atrás de Android para el modal de renuncia voluntaria
  useModalBackHandler({
    isOpen: !!renouncingShare,
    onClose: () => setRenouncingShare(null),
    modalKey: 'voluntary_waiver_modal',
  })

  // Auto-cierre del modal QR cuando la invitación es reclamada (ACEPTADA)
  useEffect(() => {
    if (activeShareInvite && shouldAutoCloseShareModal(activeShareInvite.id, pendingInvites)) {
      setActiveShareInvite(null)
    }
  }, [activeShareInvite, pendingInvites])

  // Sondeo ligero (4s) mientras el modal QR/código está abierto en estado pendiente
  useEffect(() => {
    if (!activeShareInvite && activeShareBatch.length === 0) return
    const interval = setInterval(() => {
      void onRefresh()
    }, 4000)
    return () => clearInterval(interval)
  }, [activeShareInvite, activeShareBatch.length, onRefresh])

  // Apertura automática del modal de nueva participación si viene de la acción rápida "Compartir"
  useEffect(() => {
    if (autoOpenCreateShare && isOwner && !sharingClosed) {
      setShowCreateSheet(true)
      onAutoOpenHandled?.()
    }
  }, [autoOpenCreateShare, isOwner, sharingClosed, onAutoOpenHandled])

  // Cerrar menú flotante al hacer scroll o pulsar Escape
  useEffect(() => {
    if (!activeMenu) return

    const handleClose = () => setActiveMenu(null)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveMenu(null)
    }

    window.addEventListener('scroll', handleClose, { passive: true, capture: true })
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('scroll', handleClose, { capture: true })
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [activeMenu])

  const openShareModal = (invites: ShareableInviteItem[]) => {
    if (invites.length === 0) return
    if (onOpenShareModal) {
      onOpenShareModal(invites)
    } else {
      setActiveShareBatch(invites)
    }
  }

  const handleManualRefresh = async () => {
    setIsRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setIsRefreshing(false)
    }
  }

  // Cancelar todas las invitaciones pendientes en bloque
  const handleCancelAllPendingInvites = async () => {
    setConfirmState({
      ...buildCancelAllInvitesConfirmConfig(activePendingInvites.length, totalPendingPct),
      onConfirm: async () => {
        setActionLoadingId('all-pending')
        setActionMsg(null)
        try {
          const { error } = await supabase.rpc('cancel_all_pending_invites', {
            p_ticket_id: ticketId,
          })
          if (error) throw error

          setActionMsg({
            type: 'success',
            text: `Se han cancelado las ${activePendingInvites.length} invitaciones pendientes. Has recuperado el ${totalPendingPct}% de cuota.`,
          })
          await onRefresh()
        } catch (err: unknown) {
          console.error('Error cancelando todas las invitaciones pendientes:', err)
          setActionMsg({
            type: 'error',
            text:
              err instanceof Error
                ? err.message
                : 'Error al cancelar todas las invitaciones pendientes.',
          })
        } finally {
          setActionLoadingId(null)
        }
      },
    })
  }

  // v1.35.0: eliminar una invitación pendiente recuperando o repartiendo su porcentaje
  const handleDeleteInvite = async (mode: DeleteInviteMode) => {
    if (!deletingInvite) return
    const { invite } = deletingInvite
    setDeleteLoadingMode(mode)
    setActionMsg(null)
    try {
      const { error } = await supabase.rpc('cancel_pending_invite', {
        p_invite_id: invite.id,
        p_mode: mode,
      })
      if (error) throw error
      setDeletingInvite(null)
      setActionMsg({
        type: 'success',
        text:
          mode === 'recuperar'
            ? `Invitación eliminada. Has recuperado el ${formatSharePercent(Number(invite.percentage))}.`
            : `Invitación eliminada. Su ${formatSharePercent(Number(invite.percentage))} se ha repartido a partes iguales.`,
      })
      await onRefresh()
    } catch (err: unknown) {
      console.error('Error eliminando la invitación:', err)
      setActionMsg({
        type: 'error',
        text: extractSupabaseErrorMessage(err, 'No se pudo eliminar la invitación.'),
      })
      setDeletingInvite(null)
    } finally {
      setDeleteLoadingMode(null)
    }
  }

  // Solicitar renuncia (Propietario pide al participante que devuelva su cuota)
  const handleRequestWaiver = async (shareId: string) => {
    setConfirmState({
      ...buildRequestWaiverConfirmConfig(),
      onConfirm: async () => {
        setActionLoadingId(shareId)
        setActiveMenu(null)
        setActionMsg(null)
        try {
          const { error } = await supabase.rpc('request_share_waiver', {
            p_share_id: shareId,
          })
          if (error) throw error

          setActionMsg({
            type: 'success',
            text: 'Solicitud de renuncia enviada al participante.',
          })
          await onRefresh()
        } catch (err: unknown) {
          console.error('Error solicitando renuncia:', err)
          setActionMsg({
            type: 'error',
            text: err instanceof Error ? err.message : 'Error al enviar la solicitud de renuncia.',
          })
        } finally {
          setActionLoadingId(null)
        }
      },
    })
  }

  // Responder a solicitud de renuncia (Participante acepta o rechaza devolver)
  const handleRespondWaiver = async (shareId: string, accept: boolean) => {
    // Participación firmada con certificado: la devolución exige renuncia firmada
    if (accept && hasDigitalSignatureForCurrentUser && onRequireDigitalRenounce) {
      setConfirmState({
        ...buildSignedWaiverConfirmConfig(),
        onConfirm: async () => {
          setConfirmState(null)
          onRequireDigitalRenounce()
        },
      })
      return
    }

    setConfirmState({
      ...buildWaiverResponseConfirmConfig(accept, true),
      onConfirm: async () => {
        setActionLoadingId(shareId)
        setActionMsg(null)
        try {
          const { error } = await supabase.rpc('respond_share_waiver', {
            p_share_id: shareId,
            p_accept: accept,
          })
          if (error) throw error

          if (accept && onRenounced) {
            onRenounced()
            return
          }

          setActionMsg({
            type: 'success',
            text: accept
              ? 'Has renunciado a tu cuota correctamente.'
              : 'Has rechazado la solicitud de renuncia y conservas tu participación.',
          })
          await onRefresh()
        } catch (err: unknown) {
          console.error('Error respondiendo a la renuncia:', err)
          const rawMsg = extractSupabaseErrorMessage(err, 'Error al responder a la solicitud de renuncia.')
          if (accept && /firma electr[oó]nica/i.test(rawMsg) && onRequireDigitalRenounce) {
            setActionMsg({
              type: 'error',
              text: 'Esta participación está firmada con certificado digital: firma la renuncia para devolverla.',
            })
            onRequireDigitalRenounce()
            return
          }
          setActionMsg({ type: 'error', text: rawMsg })
        } finally {
          setActionLoadingId(null)
        }
      },
    })
  }

  // Renuncia voluntaria iniciada por el propio participante
  const handleConfirmVoluntaryWaiver = async () => {
    if (!renouncingShare) return

    // Si la participación está firmada con certificado digital, exigir firma electrónica
    if (hasDigitalSignatureForCurrentUser && onRequireDigitalRenounce) {
      setRenouncingShare(null)
      onRequireDigitalRenounce()
      return
    }

    setIsRenouncing(true)
    setActionMsg(null)

    try {
      const { error } = await supabase.rpc('renounce_own_participation', {
        p_share_id: renouncingShare.id,
      })

      if (error) throw error

      if (isCertifiedTicket && user?.id) {
        await supabase.from('ticket_legal_events').insert({
          ticket_id: ticketId,
          participation_id: renouncingShare.id,
          actor_user_id: user.id,
          event_type: 'PARTICIPATION_RENOUNCED',
          actor_name:
            renouncingShare.profiles?.display_name ||
            user.email?.split('@')[0] ||
            'Partícipe',
          payload_sha256: `std-renounce-${renouncingShare.id}-${Date.now()}`,
          share_percentage: Number(renouncingShare.percentage),
        })
      }

      setRenouncingShare(null)

      if (onRenounced) {
        onRenounced()
        return
      }

      setActionMsg({
        type: 'success',
        text: `Has renunciado voluntariamente a tu participación del ${renouncingShare.percentage}%.`,
      })
      await onRefresh()
    } catch (err: unknown) {
      console.error('Error al renunciar voluntariamente:', err)
      setActionMsg({
        type: 'error',
        text: extractSupabaseErrorMessage(err, 'Error al procesar la renuncia voluntaria.'),
      })
    } finally {
      setIsRenouncing(false)
    }
  }

  // Custodio solicita confirmación de cobro al participante
  const handleRequestPrizePayoutConfirmation = async (shareId: string) => {
    setActionLoadingId(shareId)
    setActionMsg(null)
    try {
      await requestPrizePayoutConfirmation(shareId)
      setActionMsg({
        type: 'success',
        text: 'Solicitud de confirmación de cobro enviada al cotitular.',
      })
      await onRefresh()
    } catch (err: unknown) {
      console.error('Error solicitando confirmación de cobro:', err)
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al enviar la solicitud de confirmación de cobro.',
      })
    } finally {
      setActionLoadingId(null)
    }
  }

  // Cotitular confirma la recepción de su parte del premio
  const handleConfirmPrizePayout = async (shareId: string) => {
    setConfirmState({
      ...buildConfirmPrizePayoutConfirmConfig(),
      onConfirm: async () => {
        setActionLoadingId(shareId)
        setActionMsg(null)
        try {
          await confirmPrizePayoutReceived(shareId)
          setActionMsg({
            type: 'success',
            text: '¡Enhorabuena! Has confirmado la recepción de tu parte del premio.',
          })
          await onRefresh()
        } catch (err: unknown) {
          console.error('Error confirmando cobro de premio:', err)
          setActionMsg({
            type: 'error',
            text: err instanceof Error ? err.message : 'Error al confirmar la recepción del premio.',
          })
        } finally {
          setActionLoadingId(null)
        }
      },
    })
  }

  // Cálculo para el Donut Chart SVG (orden estrictamente determinista por creación)
  const ownerShare = shares.find((s) => s.role === 'PROPIETARIO' && s.status === 'ACEPTADA')
  const participantShares = sortSharesDeterministically(
    shares.filter((s) => s.role === 'PARTICIPANTE' && s.status === 'ACEPTADA')
  )
  const renouncedShares = sortSharesDeterministically(
    shares.filter((s) => s.status === 'RENUNCIADA')
  )
  const activePendingInvites = isOwner
    ? sortSharesDeterministically(pendingInvites.filter((i) => i.status === 'PENDIENTE'))
    : []
  const totalPendingPct = activePendingInvites.reduce((acc, i) => acc + Number(i.percentage), 0)

  const ownerPct = ownerShare ? Number(ownerShare.percentage) : 0
  const totalAcceptedSharesPct =
    shares.reduce((acc, s) => acc + (s.status === 'ACEPTADA' ? Number(s.percentage) : 0), 0)
  const unassignedPct = Math.max(0, Math.round((100 - totalAcceptedSharesPct) * 100) / 100)

  const coOwnersPct = participantShares.reduce((acc, s) => acc + Number(s.percentage), 0)
  // v1.38.0: el resto de centésimas del propietario no se muestra (todos ven el mismo %)
  const ownerVisiblePct = visibleOwnerPercent(ownerPct, [
    ...participantShares.map((s) => Number(s.percentage)),
    ...activePendingInvites.map((i) => Number(i.percentage)),
  ])

  // v1.39.0: deslizar la tarjeta del propietario → «Repartir a partes iguales»
  const otherActivePercents = [
    ...participantShares.map((s) => Number(s.percentage)),
    ...activePendingInvites.map((i) => Number(i.percentage)),
  ]
  const canEqualize =
    isOwner &&
    Boolean(ownerShare) &&
    !sharingClosed &&
    ticketStatus !== 'LIQUIDADO' &&
    needsEqualization(ownerPct, otherActivePercents)

  const handleEqualizeShares = () => {
    const peopleCount = otherActivePercents.length + (ownerPct >= 0.1 ? 1 : 0)
    setConfirmState({
      ...buildEqualizeSharesConfirmConfig(peopleCount),
      onConfirm: async () => {
        setActionLoadingId('__equalize__')
        setActionMsg(null)
        try {
          const { data, error } = await supabase.rpc('equalize_ticket_shares', { p_ticket_id: ticketId })
          if (error) throw new Error(extractSupabaseErrorMessage(error, 'No se pudo repartir a partes iguales.'))
          const each = (data as { each_percentage?: number } | null)?.each_percentage
          setActionMsg({
            type: 'success',
            text: each != null
              ? `Reparto igualado: cada participación queda con el ${each}%.`
              : 'Reparto igualado.',
          })
          await onRefresh()
        } catch (err: unknown) {
          console.error('Error igualando el reparto:', err)
          setActionMsg({
            type: 'error',
            text: err instanceof Error ? err.message : 'No se pudo repartir a partes iguales.',
          })
        } finally {
          setActionLoadingId(null)
        }
      },
    })
  }

  // Reparto en céntimos que siempre cuadra con el total: partícipes e invitaciones
  // redondean a la baja y el depositario absorbe el resto (shareAmountAllocation.ts).
  // Un partícipe no ve las invitaciones, así que lo pendiente cuenta como una porción.
  const allocationSlices: ShareSlice[] = [
    ...(ownerShare ? [{ id: ownerShare.id, percentage: ownerPct, isOwner: true }] : []),
    ...participantShares.map((sh) => ({ id: sh.id, percentage: Number(sh.percentage), isOwner: false })),
    ...(isOwner
      ? activePendingInvites.map((inv) => ({ id: inv.id, percentage: Number(inv.percentage), isOwner: false }))
      : unassignedPct > 0
      ? [{ id: '__pendiente__', percentage: unassignedPct, isOwner: false }]
      : []),
  ]
  // v1.39.2: todos ven el mismo importe (redondeo a la baja); el resto queda al propietario sin mostrarlo
  const toCentsMap = (display: ReturnType<typeof computeDisplayShares>) =>
    new Map([...display.byId].map(([id, item]) => [id, item.cents]))
  const prizeCentsById = toCentsMap(computeDisplayShares(prizeAmountCents, allocationSlices))
  // Importe aportado por cada participación: total del registro (20 € × décimos)
  const TICKET_BASE_CENTS =
    Number(ticketPrice) > 0
      ? Math.round(Number(ticketPrice) * 100)
      : TICKET_BASE_CENTS_PER_DECIMO * normalizeDecimoCount(decimoCount)
  const baseCentsById = toCentsMap(computeDisplayShares(TICKET_BASE_CENTS, allocationSlices))
  const formatCents = (cents: number) =>
    (cents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const pendingPct = isOwner ? totalPendingPct : unassignedPct

  // Parámetros geométricos y arcos continuos para el anillo Donut sólido SVG
  const r = DONUT_RADIUS // 62
  const { circumference, arcs } = computeSolidDonutArcs(
    ownerPct,
    coOwnersPct,
    pendingPct,
    r,
    participantShares.map((s) => ({ id: s.id, percent: Number(s.percentage) }))
  )

  return (
    <div className="space-y-3 sm:space-y-5">
      {actionMsg && (
        <div
          className={`p-3 rounded-2xl text-xs font-medium flex items-center justify-between ${
            actionMsg.type === 'success'
              ? 'bg-[#3A5245] text-[#FFFFFF]'
              : 'bg-[#D04848] text-[#FFFFFF]'
          }`}
        >
          <span>{actionMsg.text}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="p-1 opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. Listado de Participaciones (arriba del todo) */}
      <div className="space-y-3">
        {/* Tarjeta del Propietario (con trigger oculto de 5 toques para sorteo de pruebas) */}
        {ownerShare && (
          <SwipeableShareCard
            shareId={ownerShare.id}
            actionLabel={canEqualize ? 'Repartir a partes iguales' : null}
            openSwipeShareId={openSwipeShareId}
            onSwipeOpenChange={setOpenSwipeShareId}
            isActionDisabled={actionLoadingId === '__equalize__'}
            actionTone="gold"
            actionIcon={Scale}
            onActionClick={handleEqualizeShares}
          >
          <div
            onClick={onOwnerCardTap}
            className={`bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] rounded-[22px] p-4 flex items-center justify-between relative overflow-hidden shadow-xs ${
              onOwnerCardTap ? 'cursor-pointer select-none' : ''
            }`}
          >
            <div className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#3A5245]" />

            <div className="flex items-center gap-3 pl-2">
              <div className="w-10 h-10 rounded-full bg-[#3A5245] text-white flex items-center justify-center font-bold text-xs shadow-inner">
                {safeImageUrl(ownerShare.profiles?.avatar_url) ? (
                  <img
                    src={safeImageUrl(ownerShare.profiles?.avatar_url)}
                    referrerPolicy="no-referrer"
                    alt="Avatar"
                    className="w-full h-full rounded-full object-cover"
                  />
                ) : (
                  <span>
                    {(ownerShare.profiles?.display_name || 'YO').slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {ownerShare.profiles?.display_name ||
                      (ownerShare.user_id === user?.id ? 'Tú (Propietario)' : 'Propietario')}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider bg-[#3A5245] text-white uppercase">
                    Propietario
                  </span>
                </div>
                <div className="flex items-center gap-1 text-[11px] text-[#3A5245] dark:text-[#C5A880] font-medium mt-0.5">
                  {ownerSigned && (
                    <ShieldCheck className="h-3 w-3" aria-label="Firmada" />
                  )}
                  <span>ACEPTADA</span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <span className="text-sm sm:text-base font-extrabold tabular-nums text-[#3A5245] dark:text-[#C5A880] break-words">
                {ownerVisiblePct}%
              </span>
              {prizeAmountCents > 0 ? (
                <div className="space-y-0.5">
                  <p className="text-[11px] font-bold text-[#3A5245] dark:text-[#C5A880] tabular-nums whitespace-nowrap">
                    {formatCents(prizeCentsById.get(ownerShare.id) ?? participantShareCents(prizeAmountCents, Number(ownerShare.percentage)))}{'\u00a0'}€
                  </p>
                  {ownerShare.prize_paid_confirmed && (
                    <span className="inline-block px-1.5 py-0.2 rounded text-[8px] font-bold tracking-wider uppercase bg-[#3A5245] text-white">
                      COBRADO
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-[10px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 tabular-nums whitespace-nowrap">
                  {formatCents(baseCentsById.get(ownerShare.id) ?? participantShareCents(TICKET_BASE_CENTS, Number(ownerShare.percentage)))}{'\u00a0'}€
                </p>
              )}
            </div>
          </div>
          </SwipeableShareCard>
        )}

        {/* Tarjetas de Participantes Aceptados */}
        {participantShares.map((share, idx) => {
          const isMe = share.user_id === user?.id
          const shareDisplayName = isMe
            ? share.profiles?.display_name || 'Tú (Participante)'
            : getShareDisplayName(share, idx)
          const isEditingThisShare =
            editingAlias?.table === 'ownership_shares' && editingAlias.id === share.id
          const swipeAction = resolveParticipantShareSwipeAction({
            isOwner,
            isMe,
            shareRole: share.role,
            shareStatus: share.status,
            waiverRequested: Boolean(share.waiver_requested),
            ticketStatus,
            prizeAmountCents,
          })
          const swipeActionLabel = getShareSwipeActionLabel(swipeAction)

          return (
            <SwipeableShareCard
              key={share.id}
              shareId={share.id}
              actionLabel={swipeActionLabel}
              openSwipeShareId={openSwipeShareId}
              onSwipeOpenChange={setOpenSwipeShareId}
              isActionDisabled={actionLoadingId === share.id}
              onActionClick={() => {
                if (swipeAction === 'renounce') {
                  setRenouncingShare(share)
                } else if (swipeAction === 'request_waiver') {
                  handleRequestWaiver(share.id)
                }
              }}
            >
              <div
                className="bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] rounded-[22px] p-4 relative space-y-2.5 transition overflow-hidden z-10"
              >
                {/* v1.37.0: sin franjas laterales de color en las tarjetas de los partícipes */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full bg-[#C5A880]/20 text-[#1D1D1F] dark:text-[#C5A880] flex items-center justify-center font-bold text-xs"
                    style={{ boxShadow: `0 0 0 2px ${participantColor(idx)}` }}
                  >
                    {safeImageUrl(share.profiles?.avatar_url) ? (
                      <img
                        src={safeImageUrl(share.profiles?.avatar_url)}
                        referrerPolicy="no-referrer"
                        alt="Avatar"
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <span>{shareDisplayName.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      {/* v1.42.0: nombre real del partícipe, bloqueado */}
                      <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {shareDisplayName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider bg-[#C5A880]/20 text-[#1D1D1F] dark:text-[#C5A880] border border-[#C5A880]/40 uppercase">
                        Participante
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[#3A5245] dark:text-[#7AA38D] font-medium mt-0.5">
                      {signedShareIds?.has(share.id) && (
                        <ShieldCheck className="h-3 w-3" aria-label="Firmada" />
                      )}
                      <span>ACEPTADA</span>
                    </div>
                    {isOwner && (
                      <div className="mt-0.5" onClick={(e) => e.stopPropagation()}>
                        {isEditingThisShare ? (
                          <input
                            type="text"
                            maxLength={80}
                            autoFocus
                            value={editingAlias.value}
                            placeholder="Nota privada (solo la ves tú)"
                            disabled={isSavingAlias}
                            onFocus={(e) => {
                              if (editingAlias.hasCustomLabel) e.currentTarget.select()
                            }}
                            onChange={(e) =>
                              setEditingAlias({ ...editingAlias, value: e.target.value })
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveAlias()
                              if (e.key === 'Escape') setEditingAlias(null)
                            }}
                            onBlur={() => void handleSaveAlias()}
                            className="px-2 py-0.5 text-[11px] rounded-lg border border-[#C5A880] bg-gray-50 dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#1D1D1F]/40 dark:placeholder:text-[#F5F5F7]/40 focus:outline-none w-44"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              const existingNote = share.custom_label?.trim() || ''
                              setEditingAlias({
                                table: 'ownership_shares',
                                id: share.id,
                                target: share.owner_note_source ?? { type: 'share', id: share.id },
                                value: existingNote,
                                placeholder: 'Nota privada',
                                hasCustomLabel: Boolean(existingNote),
                              })
                            }}
                            aria-label={share.custom_label?.trim() ? 'Editar nota privada' : 'Añadir nota privada'}
                            className="inline-flex items-center gap-1 max-w-[12rem] text-[11px] text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] transition cursor-pointer"
                          >
                            <Pencil className="h-3 w-3 shrink-0" />
                            <span className="truncate italic">
                              {share.custom_label?.trim() ? `Nota: ${share.custom_label.trim()}` : 'Añadir nota'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-sm sm:text-base font-bold tabular-nums text-[#1D1D1F] dark:text-[#C5A880] break-words">
                      {share.percentage}%
                    </span>
                    {prizeAmountCents > 0 ? (
                      <div className="space-y-0.5">
                        <p className="text-[11px] font-bold text-[#1D1D1F] dark:text-[#C5A880] tabular-nums whitespace-nowrap">
                          {formatCents(prizeCentsById.get(share.id) ?? participantShareCents(prizeAmountCents, Number(share.percentage)))}{'\u00a0'}€
                        </p>
                        <span
                          className={`inline-block px-1.5 py-0.2 rounded text-[8px] font-bold tracking-wider uppercase ${
                            share.prize_paid_confirmed
                              ? 'bg-[#3A5245] text-[#FFFFFF]'
                              : 'bg-[#C5A880]/25 text-[#1D1D1F] dark:text-[#C5A880]'
                          }`}
                        >
                          {share.prize_paid_confirmed ? 'COBRO CONFIRMADO' : 'PENDIENTE DE COBRO'}
                        </span>
                      </div>
                    ) : (
                      <p className="text-[10px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 tabular-nums whitespace-nowrap">
                        {formatCents(baseCentsById.get(share.id) ?? participantShareCents(TICKET_BASE_CENTS, Number(share.percentage)))}{'\u00a0'}€
                      </p>
                    )}
                  </div>

                  {/* Menú de acciones para el Propietario (Solicitar Confirmación de Cobro) */}
                  {(() => {
                    const canRequestPayout = isOwner && prizeAmountCents > 0 && !share.prize_paid_confirmed
                    if (!canRequestPayout) return null

                    return (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            if (activeMenu?.shareId === share.id) {
                              setActiveMenu(null)
                              return
                            }
                            const rect = e.currentTarget.getBoundingClientRect()
                            const openUpward = rect.bottom + 80 > window.innerHeight
                            setActiveMenu({
                              shareId: share.id,
                              top: openUpward ? rect.top - 6 : rect.bottom + 6,
                              right: Math.max(12, window.innerWidth - rect.right),
                              openUpward,
                              isResend: Boolean(share.prize_payout_requested_at),
                            })
                          }}
                          className="p-1.5 rounded-lg text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                          title="Opciones del participante"
                          aria-label="Opciones del participante"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    )
                  })()}
                </div>
              </div>

              {/* Si se ha solicitado confirmación de cobro y sigue pendiente */}
              {share.prize_payout_requested_at && !share.prize_paid_confirmed && (
                <div className="pl-2 pt-1.5 border-t border-amber-100/80">
                  <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                    <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span>Solicitud de confirmación de cobro enviada. Esperando respuesta del participante.</span>
                  </div>
                </div>
              )}

              {/* Botón para que el cotitular confirme la recepción de su premio */}
              {isMe &&
                share.role === 'PARTICIPANTE' &&
                share.status === 'ACEPTADA' &&
                prizeAmountCents > 0 &&
                !share.prize_paid_confirmed && (
                  <div className="pl-2 pt-2 border-t border-emerald-100">
                    <button
                      type="button"
                      onClick={() => handleConfirmPrizePayout(share.id)}
                      disabled={actionLoadingId === share.id}
                      className="w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition active:scale-98 disabled:opacity-50 cursor-pointer"
                    >
                      {actionLoadingId === share.id ? (
                        <Loader2 className="h-4 w-4 animate-spin text-white" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 text-emerald-200" />
                      )}
                      <span>
                        Confirmar cobro recibido (
                        {formatCents(prizeCentsById.get(share.id) ?? participantShareCents(prizeAmountCents, Number(share.percentage)))}{' '}
                        €)
                      </span>
                    </button>
                  </div>
                )}

              {/* Si la renuncia ya fue solicitada */}
              {share.waiver_requested && (
                <div className="pl-2 pt-1 border-t border-amber-100">
                  {isMe ? (
                    /* Participante viendo su propia renuncia solicitada */
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-amber-900 space-y-2">
                      <div className="flex items-start gap-1.5 text-xs">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold">Solicitud de renuncia recibida</p>
                          <p className="text-[11px] text-amber-800">
                            El propietario te solicita renunciar a este {share.percentage}%. Si aceptas, la cuota volverá al propietario.
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleRespondWaiver(share.id, true)}
                          disabled={actionLoadingId === share.id}
                          className="flex-1 py-1.5 px-2 bg-emerald-600 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-emerald-700 active:scale-95 transition shadow-xs"
                        >
                          {actionLoadingId === share.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <>
                              <Check className="h-3 w-3" />
                              <span>Aceptar y devolver</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleRespondWaiver(share.id, false)}
                          disabled={actionLoadingId === share.id}
                          className="flex-1 py-1.5 px-2 bg-white border border-gray-300 text-gray-700 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 hover:bg-gray-50 active:scale-95 transition"
                        >
                          <X className="h-3 w-3" />
                          <span>Rechazar</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Propietario u otros viendo el aviso */
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200">
                      <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>Solicitud de renuncia enviada. Esperando respuesta del participante.</span>
                    </div>
                  )}
                </div>
              )}

              </div>
            </SwipeableShareCard>
          )
        })}

        {/* Participantes que han renunciado formalmente a su cuota */}
        {renouncedShares.map((share) => {
          const isMe = share.user_id === user?.id
          const shareDisplayName =
            share.profiles?.display_name || (isMe ? 'Tú' : 'Participante')

          return (
            <div
              key={share.id}
              className="bg-[#1D1D1F]/[0.04] dark:bg-[#1D1D1F]/50 border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] rounded-[22px] p-4 relative shadow-xs"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 flex items-center justify-center font-bold text-xs">
                    {safeImageUrl(share.profiles?.avatar_url) ? (
                      <img
                        src={safeImageUrl(share.profiles?.avatar_url)}
                        referrerPolicy="no-referrer"
                        alt="Avatar"
                        className="w-full h-full rounded-full object-cover grayscale"
                      />
                    ) : (
                      <span>{shareDisplayName.slice(0, 2).toUpperCase()}</span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50">
                        {shareDisplayName}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 uppercase">
                        Rechazada
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-base font-bold tabular-nums text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50">
                    0%
                  </span>
                  <p className="text-[10px] text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40 tabular-nums whitespace-nowrap">
                    0,00 €
                  </p>
                </div>
              </div>
            </div>
          )
        })}

        {/* 4. Invitaciones Pendientes (Exclusivo para el Propietario) */}
        {isOwner && activePendingInvites.map((invite, idx) => {
          const inviteDisplayName = getShareDisplayName(invite, participantShares.length + idx)
          const badgeState = getShareBadgeState(invite)
          const isEditingThisInvite =
            editingAlias?.table === 'pending_invites' && editingAlias.id === invite.id

          return (
          <SwipeableShareCard
            key={invite.id}
            shareId={invite.id}
            actionLabel={ticketStatus !== 'LIQUIDADO' ? 'Eliminar' : null}
            openSwipeShareId={openSwipeShareId}
            onSwipeOpenChange={setOpenSwipeShareId}
            actionIcon={Trash2}
            onActionClick={() => setDeletingInvite({ invite, name: inviteDisplayName })}
          >
          {/* v1.39.0: fondo opaco para que el rojo del deslizamiento no se transparente */}
          <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px]">
          <div
            className="bg-[#C5A880]/15 border border-dashed border-[#C5A880] rounded-[22px] p-3.5 relative overflow-hidden space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  {isEditingThisInvite ? (
                    <input
                      type="text"
                      maxLength={40}
                      autoFocus
                      value={editingAlias.value}
                      placeholder={editingAlias.placeholder}
                      disabled={isSavingAlias}
                      onFocus={(e) => {
                        if (editingAlias.hasCustomLabel) e.currentTarget.select()
                      }}
                      onChange={(e) =>
                        setEditingAlias({ ...editingAlias, value: e.target.value })
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleSaveAlias()
                        if (e.key === 'Escape') setEditingAlias(null)
                      }}
                      onBlur={() => void handleSaveAlias()}
                      className="px-2 py-0.5 text-xs font-bold rounded-lg border border-[#C5A880] bg-white dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] placeholder:text-[#1D1D1F]/40 dark:placeholder:text-[#F5F5F7]/40 focus:outline-none w-40"
                    />
                  ) : (
                    <>
                      <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {inviteDisplayName}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const existingCustom = invite.custom_label?.trim() || ''
                          setEditingAlias({
                            table: 'pending_invites',
                            id: invite.id,
                            target: { type: 'invite', id: invite.id },
                            value: existingCustom,
                            placeholder: inviteDisplayName,
                            hasCustomLabel: Boolean(existingCustom),
                          })
                        }}
                        aria-label="Editar nombre de participación"
                        className="p-1 rounded-lg text-[#1D1D1F]/45 dark:text-[#F5F5F7]/45 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-semibold tracking-wider uppercase ${
                      badgeState === 'ENVIADA'
                        ? 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300 border border-sky-500/30'
                        : 'bg-[#C5A880] text-[#1D1D1F]'
                    }`}
                  >
                    {badgeState === 'ENVIADA' ? 'ENVIADA' : 'Pendiente'}
                  </span>
                </div>
                {regeneratedInviteNote(invite.regenerated_from) && (
                  <p className="text-[10px] font-medium text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                    {regeneratedInviteNote(invite.regenerated_from)}
                  </p>
                )}
              </div>

              <div className="text-right shrink-0">
                <span className="text-base font-extrabold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {invite.percentage}%
                </span>
                <p className="text-[10px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 tabular-nums">
                  {formatCents(baseCentsById.get(invite.id) ?? participantShareCents(TICKET_BASE_CENTS, Number(invite.percentage)))}{'\u00a0'}€
                </p>
              </div>
            </div>

            {/* Compartir; v1.39.0: Eliminar se hace deslizando la tarjeta a la izquierda */}
            <div className="pt-1 border-t border-[#C5A880]/30 flex gap-2">
              <button
                type="button"
                onClick={() => setActiveShareInvite(invite)}
                className="flex-1 min-h-[44px] py-2 px-3 bg-white dark:bg-[#1D1D1F] border border-[#C5A880]/60 rounded-xl text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#C5A880]/10 active:scale-95 transition shadow-xs cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5 text-[#1D1D1F] dark:text-[#C5A880]" />
                <span>Compartir</span>
              </button>
            </div>
          </div>
          </div>
          </SwipeableShareCard>
          )
        })}
      </div>

      {/* 2. Botón Cancelar todas las pendientes (debajo de participaciones y encima del Donut) */}
      {isOwner && activePendingInvites.length >= 1 && ticketStatus !== 'LIQUIDADO' && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleCancelAllPendingInvites}
            disabled={actionLoadingId === 'all-pending'}
            className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-xs font-semibold active:scale-[0.98] transition shadow-xs cursor-pointer"
          >
            {actionLoadingId === 'all-pending' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            )}
            <span>Cancelar todas las pendientes (recuperar {totalPendingPct}%)</span>
          </button>
        </div>
      )}

      {/* 3. Gráfico Donut SVG Sólido (debajo del botón de cancelar) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] p-3.5 sm:p-5 border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-sm flex flex-col items-center justify-center relative">
        <button
          type="button"
          onClick={handleManualRefresh}
          disabled={isRefreshing}
          className="absolute top-3 right-3 p-1.5 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition active:scale-95 cursor-pointer"
          title="Actualizar reparto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-[#C5A880]' : ''}`} />
        </button>

        <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center">
          <svg
            className="w-full h-full"
            viewBox="0 0 160 160"
            role="img"
            aria-label="Gráfico de distribución de propiedad"
          >
            <circle
              cx="80"
              cy="80"
              r={r}
              fill="none"
              stroke="currentColor"
              className="text-[#E5E7EB] dark:text-[#2C2C2E]"
              strokeWidth={DONUT_STROKE_WIDTH}
            />
            {arcs.map((arc) => {
              const needsCapGap = arcs.length > 1 || arc.percent < 100
              const capGap = needsCapGap
                ? Math.min(arc.length * 0.4, DONUT_STROKE_WIDTH + circumference * (2.5 / 360))
                : 0
              const visibleLength = Math.max(0.5, arc.length - capGap)
              const visibleOffset = arc.offset - capGap / 2

              return (
                <circle
                  key={arc.key}
                  cx="80"
                  cy="80"
                  r={r}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={DONUT_STROKE_WIDTH}
                  strokeLinecap="round"
                  strokeDasharray={`${visibleLength} ${circumference}`}
                  strokeDashoffset={visibleOffset}
                  transform="rotate(-90 80 80)"
                  className="transition-all duration-500 ease-out"
                />
              )
            })}
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center select-none pointer-events-none">
            <span className="text-xl sm:text-2xl font-black text-[#3A5245] dark:text-[#C5A880] tracking-tight tabular-nums break-words">
              {ownerVisiblePct}%
            </span>
            <span className="text-[10px] font-semibold text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
              Tu cuota
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 mt-2.5 sm:mt-4 text-xs font-medium text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#4E6E5D] shrink-0" />
            <span>
              {ownerShare?.profiles?.display_name || 'Propietario'}:{' '}
              <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">{ownerVisiblePct}%</strong>
            </span>
          </div>

          {participantShares.map((s, idx) => (
            <div key={s.id} className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: participantColor(idx) }}
              />
              <span>
                {getShareDisplayName(s, idx)}:{' '}
                <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">{Number(s.percentage)}%</strong>
              </span>
            </div>
          ))}

          {isOwner ? (
            activePendingInvites.length > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C5A880]/45 shrink-0" />
                <span>
                  Pendientes:{' '}
                  <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">{totalPendingPct}%</strong>
                </span>
              </div>
            )
          ) : (
            unassignedPct > 0 && (
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#C5A880]/45 shrink-0" />
                <span>
                  Sin asignar:{' '}
                  <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">{unassignedPct}%</strong>
                </span>
              </div>
            )
          )}
        </div>
      </div>

      {/* 4. Botón de acción principal (abajo del todo) */}
      {shouldShowCreateParticipationButton({
        isOwner,
        ticketStatus,
        availablePercentage: ownerPct,
        participationsCount:
          participantShares.filter((sh) => Number(sh.percentage) > 0).length +
          activePendingInvites.length,
        sharingClosed,
      }) && (
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowCreateSheet(true)}
            className="w-full min-h-[44px] py-3 px-4 rounded-2xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.98] cursor-pointer"
          >
            <UserPlus className="h-4 w-4 text-[#1D1D1F]" />
            {/* v1.35.0: solo se muestra si no hay participaciones (se reparte una sola vez) */}
            <span>Repartir mi {formatSharePercent(ownerPct)}</span>
          </button>
        </div>
      )}

      <DeleteInviteChoiceModal
        isOpen={!!deletingInvite}
        inviteName={deletingInvite?.name ?? ''}
        options={
          deletingInvite
            ? buildDeleteInviteOptions({
                percentage: Number(deletingInvite.invite.percentage),
                acceptedParticipants: participantShares.filter((sh) => Number(sh.percentage) > 0).length,
                pendingInvites: activePendingInvites.length,
                sharingClosed,
              })
            : []
        }
        loadingMode={deleteLoadingMode}
        onChoose={handleDeleteInvite}
        onClose={() => setDeletingInvite(null)}
      />

      {/* Modal / Bottom Sheet para crear participaciones */}
      <CreateParticipationSheet
        isOpen={showCreateSheet}
        onClose={() => setShowCreateSheet(false)}
        ticketId={ticketId}
        ticketNumber={ticketNumber}
        drawName={drawName}
        availablePercentage={ownerPct}
        totalCents={TICKET_BASE_CENTS}
        onEqualSplitComplete={async (createdInvitations) => {
          setShowCreateSheet(false)
          if (createdInvitations.length > 0) {
            openShareModal(createdInvitations)
          }
          await onRefresh()
        }}
      />

      {/* Modal para ver QR y compartir invitación existente o lote recién creado */}
      <ShareInviteModal
        isOpen={activeShareBatch.length > 0 || !!activeShareInvite}
        onClose={() => {
          setActiveShareBatch([])
          setActiveShareInvite(null)
          void onRefresh()
        }}
        onInviteShared={(inviteId, sharedAt) => {
          onMarkShareAsSent?.(inviteId, sharedAt)
          void onRefresh()
        }}
        invitations={activeShareBatch.length > 0 ? activeShareBatch : undefined}
        invite={
          activeShareInvite
            ? {
                id: activeShareInvite.id,
                short_code: activeShareInvite.short_code,
                invite_token: activeShareInvite.invite_token,
                percentage: Number(activeShareInvite.percentage),
                label: activeShareInvite.label,
                ticketNumber,
                drawName,
              }
            : null
        }
      />

      {/* Modal de confirmación de renuncia voluntaria (z-50) */}
      {renouncingShare && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-sm bg-white dark:bg-[#1D1D1F] rounded-[22px] p-5 shadow-2xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 space-y-4 animate-in zoom-in-95 duration-150">
            {/* Cabecera con icono */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#D04848]/15 text-[#D04848] flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-tight">
                  ¿Renunciar a tu participación?
                </h3>
                <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                  Décimo {ticketNumber} · {drawName}
                </p>
              </div>
            </div>

            {/* Explicación legal y de negocio */}
            <div className="bg-[#D04848]/10 border border-[#D04848]/30 rounded-2xl p-3.5 text-xs text-[#1D1D1F] dark:text-[#F5F5F7] space-y-2">
              <p className="leading-relaxed">
                Vas a renunciar voluntariamente a tu participación del{' '}
                <span className="font-extrabold text-[#D04848]">
                  {renouncingShare.percentage}% (
                  {formatCents(baseCentsById.get(renouncingShare.id) ?? participantShareCents(TICKET_BASE_CENTS, Number(renouncingShare.percentage)))}{'\u00a0'}€
                </span>
                ). Esta cuota volverá automáticamente al propietario del décimo y quedará registrada
                en el historial de auditoría.
              </p>
              <p className="text-[11px] font-bold text-[#D04848] flex items-center gap-1.5">
                <span>Esta acción no se puede deshacer.</span>
              </p>
            </div>

            {/* Botones de acción */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRenouncingShare(null)}
                disabled={isRenouncing}
                className="flex-1 py-2.5 px-3 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:opacity-80 active:scale-98 transition disabled:opacity-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmVoluntaryWaiver}
                disabled={isRenouncing}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#D04848] hover:bg-[#B83B3B] text-white text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-98 transition shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isRenouncing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-white" />
                    <span>Renunciando...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="h-4 w-4 text-white" />
                    <span>Sí, renunciar</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirmar'}
        cancelLabel={confirmState?.cancelLabel}
        variant={confirmState?.variant}
        icon={confirmState?.icon}
        isLoading={isConfirmLoading}
        modalKey="ownership_confirm_action_modal"
        onClose={() => {
          if (!isConfirmLoading) setConfirmState(null)
        }}
        onConfirm={async () => {
          if (!confirmState) return
          setIsConfirmLoading(true)
          try {
            await confirmState.onConfirm()
          } finally {
            setIsConfirmLoading(false)
            setConfirmState(null)
          }
        }}
      />

      {activeMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={(e) => {
                e.stopPropagation()
                setActiveMenu(null)
              }}
            />
            <div
              role="menu"
              style={{
                position: 'fixed',
                top: `${activeMenu.top}px`,
                right: `${activeMenu.right}px`,
                transform: activeMenu.openUpward ? 'translateY(-100%)' : undefined,
              }}
              onClick={(e) => e.stopPropagation()}
              className="z-50 min-w-[240px] rounded-2xl bg-white dark:bg-[#1D1D1F] shadow-2xl border border-[#1D1D1F]/12 dark:border-[#F5F5F7]/15 py-1.5 text-xs animate-in fade-in zoom-in-95 duration-100"
            >
              <button
                type="button"
                onClick={() => {
                  const targetId = activeMenu.shareId
                  setActiveMenu(null)
                  handleRequestPrizePayoutConfirmation(targetId)
                }}
                disabled={actionLoadingId === activeMenu.shareId}
                className="w-full text-left py-2.5 px-4 text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-[#C5A880]/15 flex items-center gap-2.5 font-medium whitespace-nowrap transition cursor-pointer"
              >
                <BadgeCheck className="h-4 w-4 text-[#C5A880] shrink-0" />
                <span>
                  {activeMenu.isResend
                    ? 'Reenviar solicitud de cobro'
                    : 'Solicitar confirmación de cobro'}
                </span>
              </button>
            </div>
          </>,
          document.body
        )}
    </div>
  )
}
