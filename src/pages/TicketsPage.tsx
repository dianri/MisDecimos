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
import { ListSummaryCard } from '../components/tickets/ListSummaryCard'
import { SwipeableTicketCard } from '../components/tickets/SwipeableTicketCard'
import {
  SWIPE_HINT_TEXT,
  SWIPE_HINT_TEXT_MS,
  hasSeenSwipeHint,
  markSwipeHintSeen,
  prefersReducedMotion,
  shouldShowSwipeHint,
} from '../lib/swipeHint'
import { TicketFormModal, type EditableTicketData } from '../components/tickets/TicketFormModal'
import { visibleOwnerPercent } from '../lib/sharingRules'
import { InviteClaimModal } from '../components/tickets/InviteClaimModal'
import { LazyBarcodeScannerModal } from '../components/tickets/LazyBarcodeScannerModal'
import type { ScannedTicketPhoto } from '../lib/scannedPhotoHelper'
import { parseSelaeBarcode, type SelaeParsedTicket } from '../lib/selaeBarcodeParser'
import { classifyScannedPayload } from '../lib/scanPayloadClassifier'
import { useSearchParams } from '../hooks/useSearchParams'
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
  canEditTicketFromList,
} from '../lib/cardQuickActions'
import { resolveScannerHaveCodeTransition, resolveSwipeRightAction } from '../lib/swipeCardState'
import { ARCHIVE_SUCCESS_TOAST, RESTORE_SUCCESS_TOAST } from '../lib/archivedTickets'
import { buildTicketCreatedToast, TICKET_CREATED_TOAST_MS } from '../lib/ticketCreatedToast'
import {
  DEFAULT_HOME_FILTER,
  filterHomeTickets,
  normalizeHomeFilter,
  resolveInitialHomeFilter,
  type HomeTicketFilter,
  resolveCardNotePreview,
} from '../lib/ticketCardHelper'
import { userShareCents } from '../lib/shareAmountAllocation'
import { buildPrizesSummary, formatEuroAmount } from '../lib/prizesSummary'
import {
  PARTICIPATION_SIGNED_EVENT_TYPES,
  buildSignedSummary,
  isSharedListItem,
  percentOf,
} from '../lib/listSummaries'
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
import { countSharedWith } from '../lib/sharingRules'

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
  signedParticipationTicketIds: Set<string>
  /** v1.41.0: notas privadas propias por décimo (vista previa en la tarjeta). */
  noteByTicketId: Record<string, string>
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
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false)
  const [confirmState, setConfirmState] = useState<
    (ConfirmDialogConfig & { onConfirm: () => Promise<void> }) | null
  >(null)
  const [isConfirmLoading, setIsConfirmLoading] = useState(false)

  const [claimInitialCode, setClaimInitialCode] = useState<string | null>(null)
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false)
  const [claimToastMsg, setClaimToastMsg] = useState<string | null>(null)
  // Duración del toast: 5 s por defecto; el aviso breve de «décimo añadido» dura menos
  const [toastDurationMs, setToastDurationMs] = useState(5000)
  // info: aviso neutro con los colores de la app (ej. «el sorteo aún no se ha celebrado»)
  const [toastVariant, setToastVariant] = useState<'success' | 'warning' | 'info'>('success')
  // Porcentajes de invitaciones pendientes por décimo (para que el reparto en céntimos cuadre)
  const [pendingInvitePctByTicket, setPendingInvitePctByTicket] = useState<Record<string, number[]>>({})
  const [pendingInviteTicketIds, setPendingInviteTicketIds] = useState<Set<string>>(
    () => cachedEntry?.pendingInviteTicketIds ?? new Set()
  )
  const [allTickets, setAllTickets] = useState<TicketRow[]>(() => cachedEntry?.allTickets ?? [])
  const [editingTicket, setEditingTicket] = useState<EditableTicketData | null>(null)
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
  // Participaciones en las que he firmado el acuerdo (táctil o con certificado)
  const [signedParticipationTicketIds, setSignedParticipationTicketIds] = useState<Set<string>>(
    () => cachedEntry?.signedParticipationTicketIds ?? new Set()
  )
  const [noteByTicketId, setNoteByTicketId] = useState<Record<string, string>>(
    () => cachedEntry?.noteByTicketId ?? {}
  )
  const [checkingTicketId, setCheckingTicketId] = useState<string | null>(null)
  const [togglingCollectedTicketId, setTogglingCollectedTicketId] = useState<string | null>(null)
  const pendingReturnStateRef = useRef<TicketsReturnState | null>(readTicketsReturnState())
  // v1.37.0: ¿la pestaña inicial viene pedida (enlace, invitación o vuelta atrás)?
  const explicitInitialFilterRef = useRef(
    Boolean(
      searchParams.get('filter') ||
        searchParams.get('tab') === 'participaciones' ||
        pendingReturnStateRef.current?.filter
    )
  )
  const initialFilterResolvedRef = useRef(false)
  const [activeFilter, setActiveFilter] = useState<HomeTicketFilter>(() => {
    // v1.39.0: al volver desde el detalle manda la pestaña desde la que se abrió
    if (pendingReturnStateRef.current?.filter) return pendingReturnStateRef.current.filter
    const initialFilter = searchParams.get('filter')
    if (initialFilter) return normalizeHomeFilter(initialFilter)
    // Tras aceptar una invitación se vuelve con ?tab=participaciones
    if (searchParams.get('tab') === 'participaciones') return 'participaciones'
    return pendingReturnStateRef.current?.filter ?? DEFAULT_HOME_FILTER
  })
  const [openSwipeTicketId, setOpenSwipeTicketId] = useState<string | null>(null)
  // Pista única de deslizamiento (por dispositivo, v1.34.0)
  const [swipeHintPhase, setSwipeHintPhase] = useState<'idle' | 'playing' | 'done'>(() =>
    hasSeenSwipeHint() ? 'done' : 'idle'
  )
  const [playSwipeHintMotion, setPlaySwipeHintMotion] = useState(false)

  // Al pulsar "Mis Décimos" en la cabecera, volver a la pestaña Décimos.
  // v1.39.0: solo cuando el contador cambia con la lista ya montada; al volver desde el
  // detalle la lista se monta de nuevo con el contador antiguo y no debe perder la pestaña.
  const lastResetTriggerRef = useRef(resetFilterTrigger)
  useEffect(() => {
    if (resetFilterTrigger !== lastResetTriggerRef.current) {
      lastResetTriggerRef.current = resetFilterTrigger
      setActiveFilter(DEFAULT_HOME_FILTER)
      if (searchParams.get('filter')) {
        const nextParams = new URLSearchParams(searchParams)
        nextParams.delete('filter')
        setSearchParams(nextParams, { replace: true })
      }
    }
  }, [resetFilterTrigger, searchParams, setSearchParams])

  // Auto-cierre del toast de confirmación (5 s por defecto)
  useEffect(() => {
    if (!claimToastMsg) return
    const timer = setTimeout(() => {
      setClaimToastMsg(null)
      setToastDurationMs(5000)
    }, toastDurationMs)
    return () => clearTimeout(timer)
  }, [claimToastMsg, toastDurationMs])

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
      const [
        { data: certsData },
        { data: hwCustodianData },
        { data: mySignedEvents },
        { data: myNotesData },
      ] = await Promise.all([
        supabase.from('ticket_certifications').select('ticket_id, verification_code'),
        supabase
          .from('ticket_handwritten_signatures')
          .select('ticket_id')
          .eq('signer_role', 'custodian'),
        supabase
          .from('ticket_legal_events')
          .select('ticket_id')
          .eq('actor_user_id', user.id)
          .in('event_type', [...PARTICIPATION_SIGNED_EVENT_TYPES]),
        // v1.41.0: mis notas privadas, en una sola consulta para toda la lista
        supabase.from('ticket_user_notes').select('ticket_id, notes').eq('user_id', user.id),
      ])
      const nextNotes: Record<string, string> = {}
      for (const n of myNotesData || []) {
        const preview = resolveCardNotePreview(n.notes)
        if (preview) nextNotes[n.ticket_id] = preview
      }
      const nextSignedParticipations = new Set((mySignedEvents || []).map((ev) => ev.ticket_id))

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
      setSignedParticipationTicketIds(nextSignedParticipations)
      setNoteByTicketId(nextNotes)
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
        signedParticipationTicketIds: nextSignedParticipations,
        noteByTicketId: nextNotes,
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
      setToastVariant('info')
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
          // v1.39.2: el servidor comprueba las reglas y confirma el borrado
          const { error } = await supabase.rpc('delete_own_ticket', { p_ticket_id: ticketId })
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

  const isShared = useCallback(
    (item: (typeof unifiedActiveTickets)[number]) =>
      isSharedListItem(item, allShares, pendingInviteTicketIds),
    [allShares, pendingInviteTicketIds]
  )

  // Pestañas: Décimos (los guardas tú) · Participaciones (los guarda otra persona) · Premiados
  const ownTickets = useMemo(() => filterHomeTickets(unifiedActiveTickets, 'decimos'), [unifiedActiveTickets])
  const participationTickets = useMemo(
    () => filterHomeTickets(unifiedActiveTickets, 'participaciones'),
    [unifiedActiveTickets]
  )
  // v1.37.0: sin décimos propios pero con participaciones → abrir «Participaciones» al entrar
  useEffect(() => {
    if (isLoading || initialFilterResolvedRef.current) return
    initialFilterResolvedRef.current = true
    const next = resolveInitialHomeFilter({
      explicitFilter: explicitInitialFilterRef.current,
      ownCount: ownTickets.length,
      participationCount: participationTickets.length,
    })
    if (next) setActiveFilter(next)
  }, [isLoading, ownTickets.length, participationTickets.length])

  const premiadosCount = useMemo(
    () => filterHomeTickets(unifiedActiveTickets, 'premiados').length,
    [unifiedActiveTickets]
  )
  const ownSharedCount = useMemo(() => ownTickets.filter(isShared).length, [ownTickets, isShared])

  // v1.35.0: «Compartido con X» = participaciones aceptadas + invitaciones pendientes de cada décimo propio
  const sharedWithCountByTicket = useMemo(() => {
    const accepted: Record<string, number> = {}
    for (const share of allShares) {
      if (share.status !== 'ACEPTADA' || share.role === 'PROPIETARIO' || share.user_id === user?.id) continue
      if (Number(share.percentage) <= 0) continue
      accepted[share.ticket_id] = (accepted[share.ticket_id] || 0) + 1
    }
    const counts: Record<string, number> = {}
    const ticketIds = new Set([...Object.keys(accepted), ...Object.keys(pendingInvitePctByTicket)])
    for (const id of ticketIds) {
      counts[id] = countSharedWith(accepted[id] || 0, pendingInvitePctByTicket[id]?.length || 0)
    }
    return counts
  }, [allShares, user?.id, pendingInvitePctByTicket])

  const prizesSummary = useMemo(
    () =>
      buildPrizesSummary(
        allTickets,
        allShares,
        archivedTicketIds,
        user?.id || '',
        pendingInvitePctByTicket
      ),
    [allTickets, allShares, archivedTicketIds, user?.id, pendingInvitePctByTicket]
  )
  // Lo jugado se separa por pestaña: tu parte en tus décimos y en tus participaciones
  const ownPlayedSummary = useMemo(
    () =>
      buildPrizesSummary(
        allTickets.filter((t) => t.owner_id === user?.id),
        allShares,
        archivedTicketIds,
        user?.id || '',
        pendingInvitePctByTicket
      ),
    [allTickets, allShares, archivedTicketIds, user?.id, pendingInvitePctByTicket]
  )
  const participationPlayedSummary = useMemo(
    () =>
      buildPrizesSummary(
        allTickets.filter((t) => t.owner_id !== user?.id),
        allShares,
        archivedTicketIds,
        user?.id || '',
        pendingInvitePctByTicket
      ),
    [allTickets, allShares, archivedTicketIds, user?.id, pendingInvitePctByTicket]
  )
  const participationSignedSummary = useMemo(
    () => buildSignedSummary(participationTickets, signedParticipationTicketIds),
    [participationTickets, signedParticipationTicketIds]
  )

  const isAnyTicketsModalOpen =
    isAddTicketOpen || isTicketScannerOpen || isClaimModalOpen || isQrScannerOpen || Boolean(confirmState)
  const visibleCardCount =
    activeFilter === 'decimos'
      ? ownTickets.length
      : activeFilter === 'participaciones'
      ? participationTickets.length
      : premiadosCount

  useEffect(() => {
    if (swipeHintPhase !== 'idle') return
    // Espera a que no haya ningún modal (también los globales: avisos, instalar app…)
    const poll = window.setInterval(() => {
      const show = shouldShowSwipeHint({
        alreadySeen: false,
        cardCount: visibleCardCount,
        isLoading,
        isModalOpen: isAnyTicketsModalOpen || Boolean(document.querySelector('[role="dialog"]')),
      })
      if (!show) return
      window.clearInterval(poll)
      markSwipeHintSeen()
      setSwipeHintPhase('playing')
      setPlaySwipeHintMotion(!prefersReducedMotion())
    }, 700)
    return () => window.clearInterval(poll)
  }, [swipeHintPhase, visibleCardCount, isLoading, isAnyTicketsModalOpen])

  useEffect(() => {
    if (swipeHintPhase !== 'playing') return
    const end = window.setTimeout(() => {
      setSwipeHintPhase('done')
      setPlaySwipeHintMotion(false)
    }, SWIPE_HINT_TEXT_MS)
    return () => window.clearTimeout(end)
  }, [swipeHintPhase])

  const filteredActiveTickets =
    activeFilter === 'decimos'
      ? ownTickets
      : activeFilter === 'participaciones'
      ? participationTickets
      : filterHomeTickets(unifiedActiveTickets, 'premiados')

  return (
    <div className="space-y-4 pb-24 max-w-xl mx-auto">
      {/* Selector segmentado (Décimos / Participaciones / Premiados) con contadores */}
      <div
        role="tablist"
        aria-label="Filtrar décimos por resultado"
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-[#1D1D1F]/[0.05] dark:bg-[#F5F5F7]/[0.08] border border-[#1D1D1F]/[0.06] dark:border-[#F5F5F7]/[0.08]"
      >
        {(
          [
            { id: 'decimos', label: 'Décimos', count: ownTickets.length },
            { id: 'participaciones', label: 'Participaciones', count: participationTickets.length },
            { id: 'premiados', label: 'Premiados', count: premiadosCount },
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

      {/* Tarjeta resumen de cada pestaña (discreta, mismo formato en las tres) */}
      {!isLoading && activeFilter === 'decimos' && ownTickets.length > 0 && (
        <ListSummaryCard
          label="Jugado"
          value={formatEuroAmount(ownPlayedSummary.totalPlayedEuros)}
          tone="gold"
          footerLabel={
            <>
              Compartidos:{' '}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {ownSharedCount} de {ownTickets.length}
              </span>
            </>
          }
          percent={percentOf(ownSharedCount, ownTickets.length)}
          progressLabel="Décimos que compartes"
        />
      )}
      {!isLoading && activeFilter === 'participaciones' && participationTickets.length > 0 && (
        <ListSummaryCard
          label="Jugado"
          value={formatEuroAmount(participationPlayedSummary.totalPlayedEuros)}
          tone="green"
          footerLabel={
            <>
              Firmados:{' '}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {participationSignedSummary.signedCount} de {participationSignedSummary.totalCount}
              </span>
            </>
          }
          percent={participationSignedSummary.signedPercent}
          progressLabel="Participaciones con el acuerdo firmado por ti"
        />
      )}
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
              : activeFilter === 'participaciones'
              ? 'No tienes participaciones'
              : 'No tienes décimos'}
          </h3>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 max-w-xs mx-auto">
            {unifiedActiveTickets.length === 0
              ? 'Pulsa el botón Añadir abajo para escanear un décimo, introducirlo manualmente o canjear un código.'
              : activeFilter === 'premiados'
              ? 'Cuando compruebes un sorteo con premio, aparecerá aquí.'
              : activeFilter === 'participaciones'
              ? 'Aquí verás las participaciones que te comparten otras personas.'
              : 'Aquí verás los décimos que guardas tú, los compartas o no.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 pb-28">
          {swipeHintPhase === 'playing' && (
            <p
              role="status"
              className="text-center text-xs font-semibold text-[#3A5245] dark:text-[#C5A880] bg-[#3A5245]/[0.07] dark:bg-[#C5A880]/10 rounded-xl py-2 px-3"
            >
              {SWIPE_HINT_TEXT}
            </p>
          )}
          {filteredActiveTickets.map((item, index) => {
            const ownerOrUserShare = allShares.find(
              (s) =>
                s.ticket_id === item.ticket.id &&
                s.user_id === user?.id &&
                s.status === 'ACEPTADA'
            )
            const isItemCollected =
              Boolean(ownerOrUserShare?.prize_paid_confirmed) ||
              item.ticket.status === 'LIQUIDADO'

            const itemSealStatus = resolveTicketSealState({
              hasDigitalCert: Boolean(certByTicketId[item.ticket.id]),
              hasCustodianHandwritten: hwCustodianTicketIds.has(item.ticket.id),
              verificationCode: certByTicketId[item.ticket.id] || null,
            })
            const itemCanEdit = canEditTicketFromList({
              ticketId: item.ticket.id,
              isOwner: item.isOwner,
              status: item.ticket.status,
              lastCheckedAt: item.ticket.last_checked_at,
              shares: allShares,
              isSigned: Boolean(itemSealStatus?.isSigned),
            })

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
                allowEdit={itemCanEdit}
                onEditClick={() =>
                  setEditingTicket({
                    id: item.ticket.id,
                    number: item.ticket.number,
                    serie: item.ticket.serie,
                    fraccion: item.ticket.fraccion,
                    draw_type: item.ticket.draw_type,
                    draw_name: item.ticket.draw_name,
                    draw_date: item.ticket.draw_date,
                    decimo_count: item.ticket.decimo_count,
                  })
                }
                onCardClick={handleTicketClick}
                playSwipeHint={playSwipeHintMotion && index === 0}
              >
                <TicketListItemCard
                  ticket={item.ticket}
                  userPercentage={
                    item.isOwner
                      ? visibleOwnerPercent(item.userPercentage, getOwnerOtherPercentages(item.ticket.id))
                      : item.userPercentage
                  }
                  isOwner={item.isOwner}
                  otherPercentages={item.isOwner ? getOwnerOtherPercentages(item.ticket.id) : undefined}
                  participantsCount={item.participantsCount}
                  sharedWithCount={item.isOwner ? sharedWithCountByTicket[item.ticket.id] || 0 : 0}
                  hasParticipations={hasThirdPartyParticipations({
                    ticketId: item.ticket.id,
                    shares: allShares,
                    pendingInviteTicketIds,
                  })}
                  isArchived={item.isArchived}
                  isCollected={isItemCollected}
                  isCheckingPrize={checkingTicketId === item.ticket.id}
                  isTogglingCollected={togglingCollectedTicketId === item.ticket.id}
                  sealStatus={itemSealStatus}
                  notePreview={noteByTicketId[item.ticket.id]}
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
      {/* Franja del color del fondo detrás del botón: los décimos no se ven por debajo */}
      <div className="fixed bottom-0 inset-x-0 z-20 bg-[#F5F5F7] dark:bg-[#000000] px-4 pt-2 pb-[calc(1.25rem+env(safe-area-inset-bottom))] md:pb-6">
       <div className="max-w-lg mx-auto">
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
      </div>

      {/* Modales */}
      <TicketFormModal
        isOpen={Boolean(editingTicket)}
        editTicket={editingTicket}
        onClose={() => setEditingTicket(null)}
        onCreated={() => {}}
        onUpdated={() => {
          loadTickets()
          setToastVariant('success')
          setToastDurationMs(TICKET_CREATED_TOAST_MS)
          setClaimToastMsg('Décimo actualizado')
        }}
      />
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
        onCreated={(_newTicketId, createdNumber) => {
          // Sin pantalla intermedia: se vuelve al listado con un aviso breve
          loadTickets()
          setToastVariant('success')
          setToastDurationMs(TICKET_CREATED_TOAST_MS)
          setClaimToastMsg(buildTicketCreatedToast(createdNumber))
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
          const toastMsg = `¡Participación${pctText} aceptada!`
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
              : toastVariant === 'info'
              ? 'bg-[#FBF7F0] border-[#C5A880]/60 text-[#5C4424] dark:bg-[#2C2C2E] dark:border-[#C5A880]/45 dark:text-[#F5F5F7]'
              : 'bg-[#3A5245] border-[#3A5245] text-white'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastVariant === 'info' ? (
              <CalendarClock className="h-4 w-4 text-[#C5A880] shrink-0" />
            ) : toastVariant === 'warning' ? (
              <CalendarClock className="h-4 w-4 text-amber-300 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
            )}
            <span>{claimToastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setClaimToastMsg(null)}
            className={`p-1 transition cursor-pointer ${
              toastVariant === 'info'
                ? 'text-[#5C4424]/70 hover:text-[#5C4424] dark:text-[#F5F5F7]/70 dark:hover:text-[#F5F5F7]'
                : 'text-white/80 hover:text-white'
            }`}
            title="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  )
}
