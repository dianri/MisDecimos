import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import {
  clearTicketsReturnState,
  readTicketsReturnState,
  saveTicketsReturnState,
  type TicketsReturnState,
} from '../lib/ticketListScrollHelper'
import { TicketListItemCard } from '../components/tickets/TicketListItemCard'
import { PrizesHeroCard } from '../components/tickets/PrizesHeroCard'
import { SwipeableTicketCard } from '../components/tickets/SwipeableTicketCard'
import { TicketFormModal } from '../components/tickets/TicketFormModal'
import { InviteClaimModal } from '../components/tickets/InviteClaimModal'
import { LazyBarcodeScannerModal } from '../components/tickets/LazyBarcodeScannerModal'
import type { ScannedTicketPhoto } from '../lib/scannedPhotoHelper'
import { parseSelaeBarcode, type SelaeParsedTicket } from '../lib/selaeBarcodeParser'
import { classifyScannedPayload } from '../lib/scanPayloadClassifier'
import { useSearchParams } from '../hooks/useSearchParams'
import { useModalBackHandler } from '../hooks/useModalBackHandler'
import { ConfirmActionModal } from '../components/common/ConfirmActionModal'
import {
  buildDeleteTicketConfirmConfig,
  buildRenounceParticipationConfirmConfig,
  type ConfirmDialogConfig,
  buildOwnerPrizeCollectedConfirmConfig,
} from '../lib/confirmDialogs'
import {
  classifyUserTickets,
  buildUnifiedActiveTicketsList,
  type UserTicketListsAndMetrics,
  type TicketRow,
  type OwnershipShareRow,
} from '../lib/ticketMetrics'
import {
  resolveShareButtonNavigation,
  evaluateQuickPrizeCheckPrecondition,
  formatQuickPrizeCheckToast,
  hasThirdPartyParticipations,
} from '../lib/cardQuickActions'
import { resolveScannerHaveCodeTransition, resolveSwipeRightAction } from '../lib/swipeCardState'
import { ARCHIVE_SUCCESS_TOAST, RESTORE_SUCCESS_TOAST } from '../lib/archivedTickets'
import { filterHomeTickets, type HomeTicketFilter } from '../lib/ticketCardHelper'
import { userShareCents } from '../lib/shareAmountAllocation'
import { buildPrizesSummary } from '../lib/prizesSummary'
import {
  extractSupabaseErrorMessage,
  findActiveUserShare,
  getTicketDeletionBlockReason,
  hasActiveDigitalParticipationSignature,
  resolveTicketSealState,
} from '../lib/legalAuditHelper'
import { checkTicketPrize, toggleOwnerPrizeCollected } from '../services/prizeService'
import { DecimoIcon } from '../components/icons/DecimoIcon'
import {
  Loader2,
  Camera,
  CheckCircle2,
  CalendarClock,
  X,
} from 'lucide-react'

export interface TicketsPageProps {
  resetFilterTrigger?: number
  onSelectTicket?: (
    ticketId: string,
    options?: {
      state?: {
        fromTab?: string
        claimMessage?: string
        openCreateShare?: boolean
        [key: string]: unknown
      }
    }
  ) => void
}

interface TicketsPageCacheEntry {
  allTickets: TicketRow[]
  allShares: OwnershipShareRow[]
  archivedTicketIds: Set<string>
  pendingInviteTicketIds: Set<string>
  certByTicketId: Record<string, string>
  hwCustodianTicketIds: Set<string>
  ticketLists: UserTicketListsAndMetrics
}

const ticketsPageCacheByUser = new Map<string, TicketsPageCacheEntry>()

export const TicketsPage: React.FC<TicketsPageProps> = ({
  resetFilterTrigger = 0,
  onSelectTicket,
}) => {
  const { user } = useAuth()
  const cachedEntry = user?.id ? ticketsPageCacheByUser.get(user.id) : undefined

  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab: 'decimos' | 'participaciones' | 'archivados' = 'decimos'
  const [ticketLists, setTicketLists] = useState<UserTicketListsAndMetrics>(() =>
    cachedEntry ? cachedEntry.ticketLists : classifyUserTickets([], [], new Set(), '')
  )
  const [isLoading, setIsLoading] = useState(() => !cachedEntry)

  // Modales
  const [isAddTicketOpen, setIsAddTicketOpen] = useState(false)
  const [addTicketInitialTab, setAddTicketInitialTab] = useState<'scanner' | 'manual'>('manual')
  const [isTicketScannerOpen, setIsTicketScannerOpen] = useState(false)
  const [scannedTicketData, setScannedTicketData] = useState<SelaeParsedTicket | null>(null)
  const [scannedTicketPhoto, setScannedTicketPhoto] = useState<ScannedTicketPhoto | null>(null)
  const [createdTicketModal, setCreatedTicketModal] = useState<{ id: string; number: string } | null>(null)
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false)
  const [confirmState, setConfirmState] = useState<
    (ConfirmDialogConfig & { onConfirm: () => Promise<void> }) | null
  >(null)
  const [isConfirmLoading, setIsConfirmLoading] = useState(false)

  useModalBackHandler({
    isOpen: Boolean(createdTicketModal),
    onClose: () => setCreatedTicketModal(null),
    modalKey: 'ticket_created_modal',
  })
  const [claimInitialCode, setClaimInitialCode] = useState<string | null>(null)
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false)
  const [claimToastMsg, setClaimToastMsg] = useState<string | null>(null)
  const [toastVariant, setToastVariant] = useState<'success' | 'warning'>('success')
  // Porcentajes de invitaciones pendientes por décimo (para que el reparto en céntimos cuadre)
  const [pendingInvitePctByTicket, setPendingInvitePctByTicket] = useState<Record<string, number[]>>({})
  const [pendingInviteTicketIds, setPendingInviteTicketIds] = useState<Set<string>>(
    () => cachedEntry?.pendingInviteTicketIds ?? new Set()
  )
  const [allTickets, setAllTickets] = useState<TicketRow[]>(() => cachedEntry?.allTickets ?? [])
  const [allShares, setAllShares] = useState<OwnershipShareRow[]>(
    () => cachedEntry?.allShares ?? []
  )
  const [archivedTicketIds, setArchivedTicketIds] = useState<Set<string>>(
    () => cachedEntry?.archivedTicketIds ?? new Set()
  )
  const [certByTicketId, setCertByTicketId] = useState<Record<string, string>>(
    () => cachedEntry?.certByTicketId ?? {}
  )
  const [hwCustodianTicketIds, setHwCustodianTicketIds] = useState<Set<string>>(
    () => cachedEntry?.hwCustodianTicketIds ?? new Set()
  )
  const [checkingTicketId, setCheckingTicketId] = useState<string | null>(null)
  const [togglingCollectedTicketId, setTogglingCollectedTicketId] = useState<string | null>(null)
  const pendingReturnStateRef = useRef<TicketsReturnState | null>(readTicketsReturnState())
  const [activeFilter, setActiveFilter] = useState<HomeTicketFilter>(() => {
    const initialFilter = searchParams.get('filter')
    if (initialFilter === 'premiados' || initialFilter === 'sin_premio') {
      return initialFilter
    }
    return pendingReturnStateRef.current?.filter ?? 'todos'
  })
  const [openSwipeTicketId, setOpenSwipeTicketId] = useState<string | null>(null)

  // Al pulsar "Mis Décimos" en la cabecera, volver al filtro Todos
  useEffect(() => {
    if (resetFilterTrigger > 0) {
      setActiveFilter('todos')
      if (searchParams.get('filter')) {
        const nextParams = new URLSearchParams(searchParams)
        nextParams.delete('filter')
        setSearchParams(nextParams, { replace: true })
      }
    }
  }, [resetFilterTrigger, searchParams, setSearchParams])

  // Auto-cierre del toast de confirmación tras 5 segundos
  useEffect(() => {
    if (!claimToastMsg) return
    const timer = setTimeout(() => {
      setClaimToastMsg(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [claimToastMsg])

  // Captura de mensajes informativos/toasts procedentes del historial (ej. renuncia de participación)
  useEffect(() => {
    const toastFromState =
      typeof window !== 'undefined'
        ? (window.history.state as { toastMsg?: string; claimToastMsg?: string } | null)?.toastMsg ||
          (window.history.state as { toastMsg?: string; claimToastMsg?: string } | null)?.claimToastMsg
        : undefined

    if (toastFromState) {
      setClaimToastMsg(toastFromState)
      const nextState = { ...window.history.state }
      delete nextState.toastMsg
      delete nextState.claimToastMsg
      window.history.replaceState(nextState, '', window.location.href)
    }

    const handlePopState = (e: PopStateEvent) => {
      const msg = e.state?.toastMsg || e.state?.claimToastMsg
      if (msg) {
        setClaimToastMsg(msg)
        const nextState = { ...e.state }
        delete nextState.toastMsg
        delete nextState.claimToastMsg
        window.history.replaceState(nextState, '', window.location.href)
      }
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Manejar escaneo inteligente unificado (décimos 1D o invitaciones QR)
  const handleUnifiedBarcodeScanned = (
    rawCode: string,
    scannedPhoto?: ScannedTicketPhoto | null
  ) => {
    setIsTicketScannerOpen(false)
    setIsQrScannerOpen(false)

    const classified = classifyScannedPayload(rawCode)
    if (classified.kind === 'INVITE') {
      setScannedTicketPhoto(null)
      setClaimInitialCode(classified.inviteCodeOrToken)
      setIsClaimModalOpen(true)
    } else if (classified.kind === 'TICKET') {
      setScannedTicketData(classified.parsed)
      setScannedTicketPhoto(scannedPhoto ?? null)
      setAddTicketInitialTab('manual')
      setIsAddTicketOpen(true)
    } else {
      const parsed = parseSelaeBarcode(rawCode)
      setScannedTicketData(parsed)
      setScannedTicketPhoto(scannedPhoto ?? null)
      setAddTicketInitialTab('manual')
      setIsAddTicketOpen(true)
    }
  }

  // 1. Comprobar deep-link pendiente al montar
  useEffect(() => {
    const pending = sessionStorage.getItem('pending_invite_token')
    if (pending) {
      setClaimInitialCode(pending)
      setIsClaimModalOpen(true)
      sessionStorage.removeItem('pending_invite_token')
    }
  }, [])

  // 2. Cargar billetes y calcular cuotas (stale-while-revalidate si hay caché)
  const loadTickets = useCallback(async () => {
    if (!user?.id) return

    try {
      if (!ticketsPageCacheByUser.has(user.id)) {
        setIsLoading(true)
      }

      // Cargar décimos asociados al usuario
      const { data: ticketsData, error: ticketsErr } = await supabase
        .from('tickets')
        .select('*')
        .order('created_at', { ascending: false })

      if (ticketsErr) throw ticketsErr

      // Cargar cuotas de titularidad
      const { data: sharesData, error: sharesErr } = await supabase
        .from('ownership_shares')
        .select('*')

      if (sharesErr) throw sharesErr

      // Cargar décimos archivados por el usuario
      const { data: hidesData } = await supabase
        .from('ticket_archive_hides')
        .select('ticket_id')
        .eq('user_id', user.id)

      // Cargar invitaciones pendientes para saber si el décimo ya tiene participaciones creadas
      const { data: pendingInvitesData } = await supabase
        .from('pending_invites')
        .select('ticket_id, percentage')
        .eq('status', 'PENDIENTE')

      // Cargar estado de certificación digital y firma manuscrita del depositario para el Sello Digital
      const [{ data: certsData }, { data: hwCustodianData }] = await Promise.all([
        supabase.from('ticket_certifications').select('ticket_id, verification_code'),
        supabase
          .from('ticket_handwritten_signatures')
          .select('ticket_id')
          .eq('signer_role', 'custodian'),
      ])

      const nextCertMap: Record<string, string> = {}
      for (const c of certsData || []) {
        nextCertMap[c.ticket_id] = c.verification_code
      }
      const nextHwCustodians = new Set((hwCustodianData || []).map((h) => h.ticket_id))
      const nextPendingInvites = new Set((pendingInvitesData || []).map((inv) => inv.ticket_id))
      const nextPendingPct: Record<string, number[]> = {}
      for (const inv of pendingInvitesData || []) {
        ;(nextPendingPct[inv.ticket_id] ||= []).push(Number(inv.percentage) || 0)
      }
      const nextArchivedIds = new Set((hidesData || []).map((h) => h.ticket_id))
      const nextTickets = ticketsData || []
      const nextShares = sharesData || []
      const metrics = classifyUserTickets(nextTickets, nextShares, nextArchivedIds, user.id)

      setCertByTicketId(nextCertMap)
      setHwCustodianTicketIds(nextHwCustodians)
      setPendingInviteTicketIds(nextPendingInvites)
      setPendingInvitePctByTicket(nextPendingPct)
      setAllTickets(nextTickets)
      setArchivedTicketIds(nextArchivedIds)
      setAllShares(nextShares)
      setTicketLists(metrics)

      ticketsPageCacheByUser.set(user.id, {
        allTickets: nextTickets,
        allShares: nextShares,
        archivedTicketIds: nextArchivedIds,
        pendingInviteTicketIds: nextPendingInvites,
        certByTicketId: nextCertMap,
        hwCustodianTicketIds: nextHwCustodians,
        ticketLists: metrics,
      })
    } catch (err) {
      console.error('Error cargando billetes:', err)
    } finally {
      setIsLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    loadTickets()

    // Suscripción Realtime para actualizar al haber cambios en tickets o shares
    const channel = supabase
      .channel('tickets-page-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tickets' },
        () => loadTickets()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ownership_shares' },
        () => loadTickets()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [loadTickets])

  // Listas extraídas del clasificador reactivo (sin archivados en la pantalla principal)
  const { activeTickets } = ticketLists

  const unifiedActiveTickets = buildUnifiedActiveTicketsList(activeTickets)

  // Restaurar posición de desplazamiento y filtro al volver desde Detalles
  useEffect(() => {
    const pending = pendingReturnStateRef.current
    if (!pending || isLoading) return

    const rafId = requestAnimationFrame(() => {
      const cardEl = document.querySelector(`[data-ticket-id="${pending.ticketId}"]`)
      if (cardEl) {
        cardEl.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
      } else {
        window.scrollTo({ top: pending.scrollY, behavior: 'instant' as ScrollBehavior })
      }
      clearTicketsReturnState()
      pendingReturnStateRef.current = null
    })

    return () => cancelAnimationFrame(rafId)
  }, [isLoading, activeFilter, unifiedActiveTickets.length])

  const persistScrollBeforeNavigate = (ticketId: string) => {
    saveTicketsReturnState({
      ticketId,
      scrollY: typeof window !== 'undefined' ? window.scrollY : 0,
      filter: activeFilter,
    })
  }

  const handleTicketClick = (ticketId: string) => {
    persistScrollBeforeNavigate(ticketId)
    if (onSelectTicket) {
      onSelectTicket(ticketId, { state: { fromTab: activeTab } })
    }
  }

  const handleSealBadgeClick = (ticketId: string) => {
    persistScrollBeforeNavigate(ticketId)
    if (onSelectTicket) {
      onSelectTicket(ticketId, { state: { fromTab: activeTab, openTab: 'certificacion' } })
    } else if (typeof window !== 'undefined') {
      window.location.href = `/tickets/${ticketId}?tab=certification`
    }
  }

  const handleQuickShare = (ticketId: string, hasParticipations: boolean) => {
    persistScrollBeforeNavigate(ticketId)
    if (!onSelectTicket) return
    const target = resolveShareButtonNavigation({
      ticketId,
      hasParticipations,
      fromTab: activeTab,
    })
    onSelectTicket(target.ticketId, { state: target.state })
  }

  const handleQuickPrizeCheck = async (ticket: TicketRow) => {
    const pre = evaluateQuickPrizeCheckPrecondition(ticket.draw_date)
    if (!pre.canCheck) {
      setToastVariant('warning')
      setClaimToastMsg(pre.message || `El sorteo del ${pre.shortDate} aún no se ha celebrado.`)
      return
    }

    setCheckingTicketId(ticket.id)
    try {
      const res = await checkTicketPrize({
        ticketId: ticket.id,
        number: ticket.number,
        drawType: ticket.draw_type,
        drawDate: ticket.draw_date,
        ticketPrice: Number(ticket.ticket_price),
        forceRefresh: !!ticket.last_checked_at,
      })

      const toast = formatQuickPrizeCheckToast(res, pre.shortDate)
      setToastVariant(toast.type)
      setClaimToastMsg(toast.text)

      if (res.ok !== false) {
        await loadTickets()
      }
    } catch (err: unknown) {
      console.error('Error comprobando sorteo desde tarjeta:', err)
      setToastVariant('warning')
      setClaimToastMsg(
        err instanceof Error ? err.message : 'Error al consultar resultados oficiales.'
      )
    } finally {
      setCheckingTicketId(null)
    }
  }

  // Porcentajes del resto de participaciones e invitaciones de un décimo propio
  // (para que el importe del depositario cuadre al céntimo con el reparto)
  const getOwnerOtherPercentages = (ticketId: string): number[] => [
    ...allShares
      .filter((s) => s.ticket_id === ticketId && s.status === 'ACEPTADA' && s.role !== 'PROPIETARIO')
      .map((s) => Number(s.percentage) || 0),
    ...(pendingInvitePctByTicket[ticketId] || []),
  ]

  // «Marcar cobrado» del depositario: pide confirmación y usa la RPC del servidor
  const handleToggleOwnerCollected = (
    ticket: TicketRow,
    currentlyCollected: boolean,
    _hasParticipations: boolean
  ) => {
    if (!user?.id || togglingCollectedTicketId) return
    const ownShare = allShares.find(
      (s) => s.ticket_id === ticket.id && s.user_id === user.id && s.status === 'ACEPTADA'
    )
    const amountCents = userShareCents({
      totalCents: ticket.prize_amount_cents || 0,
      percentage: Number(ownShare?.percentage ?? 0),
      isOwner: true,
      otherPercentages: getOwnerOtherPercentages(ticket.id),
    })
    const amountText = `${(amountCents / 100).toLocaleString('es-ES', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} €`
    setConfirmState({
      ...buildOwnerPrizeCollectedConfirmConfig(!currentlyCollected, amountText),
      onConfirm: () => performToggleOwnerCollected(ticket, currentlyCollected),
    })
  }

  const performToggleOwnerCollected = async (ticket: TicketRow, currentlyCollected: boolean) => {
    if (!user?.id || togglingCollectedTicketId) return
    const nextCollected = !currentlyCollected
    const previousShares = allShares

    // Actualización optimista en memoria
    setTogglingCollectedTicketId(ticket.id)
    setAllShares((prev) =>
      prev.map((share) =>
        share.ticket_id === ticket.id && share.user_id === user.id
          ? {
              ...share,
              prize_paid_confirmed: nextCollected,
              prize_paid_confirmed_at: nextCollected ? new Date().toISOString() : null,
            }
          : share
      )
    )

    try {
      await toggleOwnerPrizeCollected({
        ticketId: ticket.id,
        nextCollected,
      })

      setToastVariant('success')
      setClaimToastMsg(
        nextCollected
          ? 'Premio marcado como cobrado.'
          : 'Premio desmarcado como pendiente de cobro.'
      )
      await loadTickets()
    } catch (err: unknown) {
      setAllShares(previousShares)
      console.error('Error actualizando cobro del propietario:', err)
      setToastVariant('warning')
      setClaimToastMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de cobro.'
      )
    } finally {
      setTogglingCollectedTicketId(null)
    }
  }

  const handleSwipeArchive = async (ticketId: string, isCurrentlyArchived: boolean) => {
    try {
      const nextArchive = !isCurrentlyArchived
      const { error } = await supabase.rpc('toggle_archive_ticket', {
        p_ticket_id: ticketId,
        p_archive: nextArchive,
      })

      if (error) throw error

      setToastVariant('success')
      setClaimToastMsg(nextArchive ? ARCHIVE_SUCCESS_TOAST : RESTORE_SUCCESS_TOAST)
      await loadTickets()
    } catch (err: unknown) {
      console.error('Error al archivar décimo:', err)
      setToastVariant('warning')
      setClaimToastMsg(
        err instanceof Error ? err.message : 'No se pudo actualizar el estado de archivo.'
      )
    }
  }

  const handleSwipeDelete = async (
    ticketId: string,
    ticketNumber: string,
    isOwnerTicket: boolean,
    participantsCount: number,
    ticketStatus: string
  ) => {
    const acceptedFromShares = allShares.filter(
      (s) => s.ticket_id === ticketId && s.role === 'PARTICIPANTE' && s.status === 'ACEPTADA'
    ).length
    const acceptedThirdPartyCount =
      acceptedFromShares > 0 ? acceptedFromShares : Math.max(0, participantsCount - 1)

    const blockReason = getTicketDeletionBlockReason({
      isOwner: isOwnerTicket,
      acceptedThirdPartyCount,
      ticketStatus,
    })

    if (blockReason) {
      setToastVariant('warning')
      setClaimToastMsg(blockReason)
      return
    }

    setConfirmState({
      ...buildDeleteTicketConfirmConfig(ticketNumber),
      onConfirm: async () => {
        try {
          const { error } = await supabase.from('tickets').delete().eq('id', ticketId)
          if (error) throw error

          setToastVariant('success')
          setClaimToastMsg('Décimo eliminado correctamente.')
          await loadTickets()
        } catch (err: unknown) {
          console.error('Error eliminando décimo:', err)
          setToastVariant('warning')
          setClaimToastMsg(extractSupabaseErrorMessage(err, 'No se pudo eliminar el décimo.'))
        }
      },
    })
  }

  const handleSwipeRenounce = async (ticket: TicketRow, userPercentage: number) => {
    const userShare = findActiveUserShare(
      allShares.filter((s) => s.ticket_id === ticket.id && s.role === 'PARTICIPANTE'),
      user?.id
    )

    if (!userShare) {
      setToastVariant('warning')
      setClaimToastMsg('No se encontró una participación activa para renunciar.')
      return
    }

    // Verificar si la participación fue firmada con certificado digital
    if (user?.id) {
      const { data: legalRows } = await supabase
        .from('ticket_legal_events')
        .select('event_type, actor_user_id, participation_id, signature_b64, cert_serial')
        .eq('ticket_id', ticket.id)
        .order('created_at', { ascending: true })

      if (hasActiveDigitalParticipationSignature(legalRows || [], user.id, userShare.id)) {
        if (onSelectTicket) {
          onSelectTicket(ticket.id, {
            state: {
              fromTab: activeTab,
              openTab: 'certificacion',
              action: 'renounce',
            },
          })
        } else {
          setToastVariant('warning')
          setClaimToastMsg(
            'Esta participación está firmada con certificado digital y requiere firma electrónica para renunciar.'
          )
        }
        return
      }
    }

    setConfirmState({
      ...buildRenounceParticipationConfirmConfig(userPercentage, ticket.number),
      onConfirm: async () => {
        try {
          const { error } = await supabase.rpc('renounce_own_participation', {
            p_share_id: userShare.id,
          })

          if (error) throw error

          setToastVariant('success')
          setClaimToastMsg(
            `Has renunciado a tu participación del ${userPercentage}% en el décimo ${ticket.number}.`
          )
          await loadTickets()
        } catch (err: unknown) {
          console.error('Error renunciando a participación:', err)
          setToastVariant('warning')
          setClaimToastMsg(
            extractSupabaseErrorMessage(err, 'No se pudo completar la renuncia a la participación.')
          )
        }
      },
    })
  }

  const todosCount = unifiedActiveTickets.length
  const premiadosCount = useMemo(
    () => filterHomeTickets(unifiedActiveTickets, 'premiados').length,
    [unifiedActiveTickets]
  )
  const sinPremioCount = useMemo(
    () => filterHomeTickets(unifiedActiveTickets, 'sin_premio').length,
    [unifiedActiveTickets]
  )

  const prizesSummary = useMemo(
    () => buildPrizesSummary(allTickets, allShares, archivedTicketIds, user?.id || ''),
    [allTickets, allShares, archivedTicketIds, user?.id]
  )

  const filteredActiveTickets = filterHomeTickets(unifiedActiveTickets, activeFilter)

  return (
    <div className="space-y-4 pb-24 max-w-xl mx-auto">
      {/* Selector segmentado de filtro (Todos / Premiados / Sin premio) con contadores */}
      <div
        role="tablist"
        aria-label="Filtrar décimos por resultado"
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1D1D1F]/[0.05] dark:bg-[#F5F5F7]/[0.08] border border-[#1D1D1F]/[0.06] dark:border-[#F5F5F7]/[0.08]"
      >
        {(
          [
            { id: 'todos', label: 'Todos', count: todosCount },
            { id: 'premiados', label: 'Premiados', count: premiadosCount },
            { id: 'sin_premio', label: 'Sin premio', count: sinPremioCount },
          ] as const
        ).map((option) => {
          const isActive = activeFilter === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveFilter(option.id)}
              className={`py-2 px-2 sm:px-3 rounded-xl text-xs transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                isActive
                  ? 'bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] font-semibold shadow-xs'
                  : 'text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] font-medium'
              }`}
            >
              <span>{option.label}</span>
              <span className="tabular-nums text-[11px] font-bold opacity-70">
                {option.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Hero Card financiera Bento integrada en la pestaña Premiados */}
      {!isLoading && activeFilter === 'premiados' && (
        <PrizesHeroCard summary={prizesSummary} />
      )}

      {/* Listado unificado de décimos y participaciones activas */}
      {isLoading ? (
        <div className="flex justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-[#C5A880]" />
        </div>
      ) : filteredActiveTickets.length === 0 ? (
        <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-dashed border-black/10 dark:border-white/15 p-8 text-center space-y-2">
          <DecimoIcon className="mx-auto w-10 h-10 text-[#1D1D1F]/25 dark:text-[#F5F5F7]/25" />
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
            {unifiedActiveTickets.length === 0
              ? 'No tienes décimos ni participaciones'
              : activeFilter === 'premiados'
              ? 'No tienes décimos ni participaciones premiados'
              : 'No tienes décimos ni participaciones sin premio'}
          </h3>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 max-w-xs mx-auto">
            {unifiedActiveTickets.length === 0
              ? 'Pulsa el botón Añadir abajo para escanear un décimo, introducirlo manualmente o canjear un código.'
              : activeFilter === 'premiados'
              ? 'Cuando compruebes un sorteo con premio, aparecerá aquí.'
              : 'Los décimos ya comprobados sin premio aparecerán aquí.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 pb-28">
          {filteredActiveTickets.map((item) => {
            const ownerOrUserShare = allShares.find(
              (s) =>
                s.ticket_id === item.ticket.id &&
                s.user_id === user?.id &&
                s.status === 'ACEPTADA'
            )
            const isItemCollected =
              Boolean(ownerOrUserShare?.prize_paid_confirmed) ||
              item.ticket.status === 'LIQUIDADO'

            return (
              <SwipeableTicketCard
                key={item.ticket.id}
                ticketId={item.ticket.id}
                isArchived={item.isArchived}
                allowDelete={true}
                rightActionMode={resolveSwipeRightAction(item.isOwner)}
                openSwipeTicketId={openSwipeTicketId}
                onSwipeOpenChange={(id) => setOpenSwipeTicketId(id)}
                onArchiveClick={(id) => handleSwipeArchive(id, item.isArchived)}
                onDeleteClick={(id) =>
                  handleSwipeDelete(
                    id,
                    item.ticket.number,
                    item.isOwner,
                    item.participantsCount,
                    item.ticket.status
                  )
                }
                onRenounceClick={() => handleSwipeRenounce(item.ticket, item.userPercentage)}
                onCardClick={handleTicketClick}
              >
                <TicketListItemCard
                  ticket={item.ticket}
                  userPercentage={item.userPercentage}
                  isOwner={item.isOwner}
                  otherPercentages={item.isOwner ? getOwnerOtherPercentages(item.ticket.id) : undefined}
                  participantsCount={item.participantsCount}
                  hasParticipations={hasThirdPartyParticipations({
                    ticketId: item.ticket.id,
                    shares: allShares,
                    pendingInviteTicketIds,
                  })}
                  isArchived={item.isArchived}
                  isCollected={isItemCollected}
                  isCheckingPrize={checkingTicketId === item.ticket.id}
                  isTogglingCollected={togglingCollectedTicketId === item.ticket.id}
                  sealStatus={resolveTicketSealState({
                    hasDigitalCert: Boolean(certByTicketId[item.ticket.id]),
                    hasCustodianHandwritten: hwCustodianTicketIds.has(item.ticket.id),
                    verificationCode: certByTicketId[item.ticket.id] || null,
                  })}
                  onShareClick={handleQuickShare}
                  onSealClick={handleSealBadgeClick}
                  onCheckPrizeClick={handleQuickPrizeCheck}
                  onToggleCollectedClick={handleToggleOwnerCollected}
                />
              </SwipeableTicketCard>
            )
          })}
        </div>
      )}

      {/* Botón flotante "Añadir" */}
      <div className="fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] md:bottom-6 left-4 right-4 z-30 max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => {
            setScannedTicketData(null)
            setIsTicketScannerOpen(true)
          }}
          aria-label="Añadir décimo"
          className="w-full min-h-[48px] px-6 py-3 rounded-[22px] bg-[#C5A880] hover:bg-[#B8996E] active:scale-[0.98] text-[#1D1D1F] font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-black/15 transition cursor-pointer"
        >
          <Camera className="w-4.5 h-4.5 text-[#1D1D1F] shrink-0" />
          <span>Añadir</span>
        </button>
      </div>

      {/* Modales */}
      <TicketFormModal
        isOpen={isAddTicketOpen}
        initialTab={addTicketInitialTab}
        initialScannedData={scannedTicketData}
        initialScannedPhoto={scannedTicketPhoto}
        onClose={() => {
          setIsAddTicketOpen(false)
          setScannedTicketData(null)
          setScannedTicketPhoto(null)
        }}
        onCreated={(newTicketId, createdNumber) => {
          loadTickets()
          setCreatedTicketModal({ id: newTicketId, number: createdNumber || '' })
        }}
        onInviteScanned={(inviteCode) => {
          setClaimInitialCode(inviteCode)
          setIsClaimModalOpen(true)
        }}
        onRequestScanner={() => {
          setIsAddTicketOpen(false)
          setIsTicketScannerOpen(true)
        }}
      />

      {/* Escáner unificado abierto desde el botón Añadir o desde Escanear Código */}
      <LazyBarcodeScannerModal
        isOpen={isTicketScannerOpen}
        mode="TICKET_BARCODE"
        onClose={() => setIsTicketScannerOpen(false)}
        onScanSuccess={handleUnifiedBarcodeScanned}
        onHaveCode={() => {
          const next = resolveScannerHaveCodeTransition()
          if (next.closeScanner) setIsTicketScannerOpen(false)
          if (next.resetClaimCode) setClaimInitialCode(null)
          if (next.openClaimModal) setIsClaimModalOpen(true)
        }}
        onManualEntry={() => {
          setIsTicketScannerOpen(false)
          setScannedTicketData(null)
          setScannedTicketPhoto(null)
          setAddTicketInitialTab('manual')
          setIsAddTicketOpen(true)
        }}
      />

      <InviteClaimModal
        isOpen={isClaimModalOpen}
        initialCode={claimInitialCode}
        initialInviteCode={claimInitialCode}
        onClose={() => {
          setIsClaimModalOpen(false)
          setClaimInitialCode(null)
        }}
        onClaimed={(ticketId, percentage) => {
          setIsClaimModalOpen(false)
          setClaimInitialCode(null)

          const pctText = percentage ? ` del ${percentage}%` : ''
          const toastMsg = `¡Participación${pctText} reclamada correctamente!`
          setClaimToastMsg(toastMsg)

          // 1. Sustituye la entrada actual del historial por /?tab=participaciones
          if (typeof window !== 'undefined') {
            window.history.replaceState(
              {
                ...(window.history.state || {}),
                tab: 'billetes',
                ticketId: null,
                fromTab: 'participaciones',
                subTab: 'participaciones',
                directFallbackTab: 'participaciones',
              },
              '',
              '/?tab=participaciones'
            )
          }
          setSearchParams(
            { tab: 'participaciones' },
            {
              replace: true,
              state: {
                fromTab: 'participaciones',
                subTab: 'participaciones',
                directFallbackTab: 'participaciones',
              },
            }
          )

          // 2. Recargar billetes en segundo plano
          loadTickets()

          // 3. Navega inmediatamente a la ficha del décimo
          if (onSelectTicket && ticketId) {
            onSelectTicket(ticketId, {
              state: {
                fromTab: 'participaciones',
                claimMessage: toastMsg,
              },
            })
          }
        }}
        onRejected={() => {
          loadTickets()
          setClaimToastMsg('Invitación rechazada. El porcentaje ha regresado a la cuota del propietario.')
        }}
      />

      <LazyBarcodeScannerModal
        isOpen={isQrScannerOpen}
        mode="INVITE_QR"
        onClose={() => setIsQrScannerOpen(false)}
        onScanSuccess={handleUnifiedBarcodeScanned}
      />

      {/* Diálogo intermedio «Décimo añadido» */}
      {createdTicketModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ticket-created-title"
            className="w-full max-w-sm rounded-[24px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150 relative"
          >
            <button
              type="button"
              onClick={() => setCreatedTicketModal(null)}
              aria-label="Cerrar aviso"
              className="absolute top-4 right-4 rounded-lg p-1.5 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col items-center text-center space-y-2.5 pt-2">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#3A5245]/15 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880]">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3
                id="ticket-created-title"
                className="text-base font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Décimo añadido
              </h3>
              <p className="text-xs text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
                {createdTicketModal.number
                  ? `Décimo ${createdTicketModal.number} guardado en tu custodia`
                  : 'Décimo guardado en tu custodia'}
              </p>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreatedTicketModal(null)
                  setScannedTicketData(null)
                  setIsTicketScannerOpen(true)
                }}
                className="w-full py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold shadow-sm active:scale-98 transition cursor-pointer"
              >
                Añadir otro décimo
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = createdTicketModal.id
                  setCreatedTicketModal(null)
                  if (onSelectTicket) onSelectTicket(targetId)
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-[#1D1D1F]/12 dark:border-[#F5F5F7]/15 bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:opacity-85 active:scale-98 transition cursor-pointer"
              >
                Detalles
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación de acciones destructivas */}
      <ConfirmActionModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirmar'}
        cancelLabel={confirmState?.cancelLabel}
        variant={confirmState?.variant}
        icon={confirmState?.icon}
        isLoading={isConfirmLoading}
        modalKey="tickets_confirm_action_modal"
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

      {/* Toast informativo de acciones rápidas o reclamaciones */}
      {claimToastMsg && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 md:bottom-6 inset-x-4 max-w-sm mx-auto z-50 px-4 py-3 text-xs font-semibold rounded-[20px] shadow-2xl border flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200 ${
            toastVariant === 'warning'
              ? 'bg-[#D04848] border-[#D04848] text-white'
              : 'bg-[#3A5245] border-[#3A5245] text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastVariant === 'warning' ? (
              <CalendarClock className="h-4 w-4 text-amber-300 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            )}
            <span>{claimToastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setClaimToastMsg(null)}
            className="p-1 text-white/80 hover:text-white transition cursor-pointer"
            title="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
