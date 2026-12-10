import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import { computeSignedParties } from '../lib/signatureRows'
import { useSearchParams } from '../hooks/useSearchParams'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import {
  OwnershipBreakdownCard,
  type OwnershipShare,
  type PendingInvite,
} from '../components/tickets/OwnershipBreakdownCard'
import { ShareInviteModal } from '../components/tickets/ShareInviteModal'
import { resolveUnavailableInviteIds, type ShareableInviteItem } from '../lib/shareBatchHelper'
import {
  findNewlyAcceptedShares,
  formatShareClaimedToast,
  shouldAutoCloseShareModal,
} from '../lib/shareRealtimeHelper'
import {
  TicketAuditTimeline,
  type AuditEvent,
} from '../components/tickets/TicketAuditTimeline'
import {
  countActiveRepartoItems,
  findActiveUserShare,
  hasActiveDigitalParticipationSignature,
  mergeAuditAndLegalEvents,
} from '../lib/legalAuditHelper'
import { PrizeCheckCard } from '../components/tickets/PrizeCheckCard'
import { TicketNotesCard } from '../components/tickets/TicketNotesCard'
import type {
  TicketCertificationRow,
  TicketLegalEventRow,
} from '../components/tickets/LegalCertificationTab'
import type { TicketHandwrittenSignatureRow } from '../components/tickets/HandwrittenSignatureTab'
import {
  simulateTicketPrize,
  resetTicketPrizeSimulation,
} from '../services/prizeService'
import {
  consumeSelectShareToast,
  SELECT_SHARE_TOAST_TITLE,
  SELECT_SHARE_TOAST_SUBTITLE,
} from '../lib/cardQuickActions'
import type { Database } from '../types/database.types'
import {
  ArrowLeft,
  Lock,
  Users,
  Shield,
  ShieldCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  X,
} from 'lucide-react'
import { isTicketChecked } from '../lib/ticketCardHelper'
import { applyOwnerNotes, buildOwnerNotesMap, type OwnerNotesMap } from '../lib/shareDisplayHelper'

type TicketRow = Database['public']['Tables']['tickets']['Row']

// Pestaña de certificación cargada bajo demanda: incluye pdf-lib y node-forge,
// que solo se necesitan al certificar, firmar o descargar el documento legal.
const LegalCertificationTab = lazy(() =>
  import('../components/tickets/LegalCertificationTab').then((m) => ({
    default: m.LegalCertificationTab,
  }))
)

export interface TicketDetailPageProps {
  ticketId: string
  onBack: () => void
  onNavigateToRoot?: (
    tab?: 'decimos' | 'participaciones' | 'archivados',
    options?: { toastMsg?: string }
  ) => void
}

export const TicketDetailPage: React.FC<TicketDetailPageProps> = ({
  ticketId,
  onBack,
  onNavigateToRoot,
}) => {
  const { user } = useAuth()

  const [ticket, setTicket] = useState<TicketRow | null>(null)
  const [shares, setShares] = useState<OwnershipShare[]>([])
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([])
  // v1.42.0: notas privadas del propietario por participación/invitación (share_owner_notes)
  const [ownerNotes, setOwnerNotes] = useState<OwnerNotesMap>({})
  // Solo el reparto del propietario muestra las notas; Acuerdo y PDF usan siempre los nombres reales
  const notedBreakdown = useMemo(
    () => applyOwnerNotes(shares, pendingInvites, ownerNotes),
    [shares, pendingInvites, ownerNotes]
  )
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>([])
  const [certification, setCertification] = useState<TicketCertificationRow | null>(null)
  const [handwrittenSignatures, setHandwrittenSignatures] = useState<TicketHandwrittenSignatureRow[]>([])
  const [legalEvents, setLegalEvents] = useState<TicketLegalEventRow[]>([])
  const [isArchived, setIsArchived] = useState(false)
  const [privateNotes, setPrivateNotes] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const tabsSectionRef = useRef<HTMLDivElement | null>(null)

  const resolveDetailTab = useCallback(
    (queryTab: string | null, stateTab?: string): 'propiedad' | 'certificacion' | 'historial' | null => {
      const candidate = (queryTab || stateTab || '').trim().toLowerCase()
      if (candidate === 'certification' || candidate === 'certificacion') return 'certificacion'
      if (candidate === 'historial' || candidate === 'history') return 'historial'
      if (candidate === 'propiedad' || candidate === 'reparto') return 'propiedad'
      return null
    },
    []
  )

  const prevSharesRef = useRef<OwnershipShare[] | null>(null)

  const [activeTab, setActiveTabState] = useState<'propiedad' | 'certificacion' | 'historial'>(() => {
    const stateTab =
      typeof window !== 'undefined'
        ? (window.history.state as { openTab?: string } | null)?.openTab
        : undefined
    return resolveDetailTab(searchParams.get('tab'), stateTab) || 'propiedad'
  })

  const setActiveTab = useCallback(
    (nextTab: 'propiedad' | 'certificacion' | 'historial') => {
      setActiveTabState(nextTab)
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          next.set('tab', nextTab === 'certificacion' ? 'certification' : nextTab)
          return next
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )

  // Sincronizar ?tab=... y history.state tanto en entrada inicial como al navegar entre rutas
  useEffect(() => {
    const syncTabFromUrlOrState = () => {
      const stateTab =
        typeof window !== 'undefined'
          ? (window.history.state as { openTab?: string } | null)?.openTab
          : undefined
      const queryTab =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('tab')
          : searchParams.get('tab')
      const resolved = resolveDetailTab(queryTab, stateTab)
      if (resolved) {
        setActiveTabState(resolved)
        if (!queryTab) {
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev)
              next.set('tab', resolved === 'certificacion' ? 'certification' : resolved)
              return next
            },
            { replace: true }
          )
        }
      }
    }

    syncTabFromUrlOrState()
    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', syncTabFromUrlOrState)
      return () => window.removeEventListener('popstate', syncTabFromUrlOrState)
    }
  }, [searchParams, ticketId, resolveDetailTab, setSearchParams])
  const [autoOpenRenounceModal, setAutoOpenRenounceModal] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const stateAction = (window.history.state as { action?: string } | null)?.action
      const queryAction = new URLSearchParams(window.location.search).get('action')
      return stateAction === 'renounce' || queryAction === 'renounce'
    }
    return false
  })
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  )
  const [autoOpenCreateShare, setAutoOpenCreateShare] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return Boolean((window.history.state as { openCreateShare?: boolean } | null)?.openCreateShare)
    }
    return false
  })
  const [shareSelectToast, setShareSelectToast] = useState<{
    title: string
    subtitle: string
  } | null>(null)
  const [shareModalInvitations, setShareModalInvitations] = useState<ShareableInviteItem[]>([])
  const shareModalInvitationsRef = useRef<ShareableInviteItem[]>([])
  // v1.38.0: invitaciones del lote que ya no están pendientes (p. ej. reclamadas con el QR)
  const [shareModalUnavailableIds, setShareModalUnavailableIds] = useState<string[]>([])
  shareModalInvitationsRef.current = shareModalInvitations
  const hasTriggeredShareToastRef = useRef(false)
  const hasLoadedOnceRef = useRef(false)

  // Disparar toast flotante al entrar con selectShareToShare: true una vez cargado el décimo
  useEffect(() => {
    if (typeof window === 'undefined' || isLoading || !ticket) return

    const { shouldTrigger, cleanedState } = consumeSelectShareToast({
      historyState: window.history.state,
      isTicketLoaded: true,
      alreadyTriggered: hasTriggeredShareToastRef.current,
    })

    if (shouldTrigger) {
      hasTriggeredShareToastRef.current = true
      setShareSelectToast({
        title: SELECT_SHARE_TOAST_TITLE,
        subtitle: SELECT_SHARE_TOAST_SUBTITLE,
      })
      if (cleanedState) {
        window.history.replaceState(cleanedState, '', window.location.href)
      }
    }
  }, [isLoading, ticket])

  // Auto-cierre del toast flotante tras 5 segundos (idéntico a Comprobar sorteo)
  useEffect(() => {
    if (!shareSelectToast) return
    const timer = setTimeout(() => {
      setShareSelectToast(null)
    }, 5000)
    return () => clearTimeout(timer)
  }, [shareSelectToast])

  const handleAutoOpenHandled = useCallback(() => {
    setAutoOpenCreateShare(false)
    if (typeof window !== 'undefined' && window.history.state?.openCreateShare) {
      const nextState = { ...window.history.state }
      delete nextState.openCreateShare
      window.history.replaceState(nextState, '', window.location.href)
    }
  }, [])

  // Diagnóstico: Modo Prueba de Premio (propietario en DEV o 5 toques consecutivos en el sello digital)
  const [showSimulationPanel, setShowSimulationPanel] = useState(
    Boolean(import.meta.env.DEV)
  )
  const [sealTapCount, setSealTapCount] = useState(0)
  const [isSimulating, setIsSimulating] = useState(false)
  const lastTapRef = useRef<number>(0)

  const handleNumberBoxClick = () => {
    const now = Date.now()
    if (now - lastTapRef.current > 2500) {
      setSealTapCount(1)
    } else {
      const nextCount = sealTapCount + 1
      setSealTapCount(nextCount)
      if (nextCount >= 5) {
        setShowSimulationPanel((prev) => !prev)
        setSealTapCount(0)
      }
    }
    lastTapRef.current = now
  }

  const handleSimulatePrize = async (amount: number = 1000) => {
    if (!ticket) return
    setIsSimulating(true)
    setStatusMsg(null)
    try {
      const res = await simulateTicketPrize(ticket.id, amount)
      setStatusMsg({
        type: 'success',
        text: `Simulación activada: Premio de ${res.formattedPrize} registrado para ${
          Number(ticket.decimo_count) > 1 ? `los ${ticket.decimo_count} décimos` : 'el décimo'
        }.`,
      })
      await loadTicketDetails()
    } catch (err: unknown) {
      console.error('Error simulando premio:', err)
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al simular premio.',
      })
    } finally {
      setIsSimulating(false)
    }
  }

  const handleResetSimulation = async () => {
    if (!ticket) return
    setIsSimulating(true)
    setStatusMsg(null)
    try {
      await resetTicketPrizeSimulation(ticket.id)
      setStatusMsg({
        type: 'success',
        text: 'Simulación restablecida: Décimo devuelto a 0,00 € y estado PENDIENTE.',
      })
      await loadTicketDetails()
    } catch (err: unknown) {
      console.error('Error restableciendo simulación:', err)
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al restablecer simulación.',
      })
    } finally {
      setIsSimulating(false)
    }
  }

  // Navegación más reciente: loadTicketDetails no se recrea (ni recarga) cuando el padre pasa funciones nuevas
  const navigationRef = useRef({ onBack, onNavigateToRoot })
  navigationRef.current = { onBack, onNavigateToRoot }

  const loadTicketDetails = useCallback(async () => {
    if (!ticketId || !user?.id) return

    try {
      if (!hasLoadedOnceRef.current) {
        setIsLoading(true)
      }

      // 1. Cargar datos del billete
      const { data: ticketData, error: ticketErr } = await supabase
        .from('tickets')
        .select('*')
        .eq('id', ticketId)
        .single()

      if (ticketErr) throw ticketErr
      hasLoadedOnceRef.current = true
      setTicket(ticketData)

      // Si se accedió por entrada directa, marcar el fallback según si es cotitular o propietario
      if (typeof window !== 'undefined' && window.history.state?.isDirectEntry) {
        const isParticipant = ticketData.owner_id !== user.id
        window.history.replaceState(
          {
            ...window.history.state,
            directFallbackTab: isParticipant ? 'participaciones' : 'decimos',
          },
          '',
          window.location.href
        )
      }

      // 3. Cargar participaciones (ownership_shares con perfiles, orden estable por creación)
      const { data: sharesData, error: sharesErr } = await supabase
        .from('ownership_shares')
        .select('*, profiles:profiles!ownership_shares_user_id_fkey(id, display_name, avatar_url)')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })

      if (sharesErr) console.error('Error cargando participaciones:', sharesErr)
      const loadedShares = (sharesData as unknown as OwnershipShare[]) || []
      if (prevSharesRef.current !== null) {
        const newlyAccepted = findNewlyAcceptedShares(prevSharesRef.current, loadedShares)
        if (newlyAccepted.length > 0) {
          setShareSelectToast({
            title: formatShareClaimedToast(newlyAccepted[0]),
            subtitle: 'La lista de reparto se ha actualizado automáticamente.',
          })
        }
      }
      prevSharesRef.current = loadedShares
      setShares(loadedShares)

      // Protección de acceso: si el usuario no es propietario, verificar que conserve participación activa
      const isTicketOwner = ticketData.owner_id === user.id
      if (!isTicketOwner) {
        const myShare = loadedShares.find((s) => s.user_id === user.id)
        const hasActiveShare = Boolean(
          myShare &&
          (myShare.status === 'ACEPTADA' || myShare.status === 'PENDIENTE') &&
          Number(myShare.percentage) > 0
        )

        if (!hasActiveShare) {
          const isRenounced = myShare?.status === 'RENUNCIADA'
          const toastMsg = isRenounced
            ? 'Ya no tienes acceso a este décimo porque renunciaste a tu participación.'
            : 'Ya no tienes acceso a este décimo.'

          if (user?.id && ticketId) {
            try {
              await supabase
                .from('notifications')
                .update({ is_read: true })
                .eq('user_id', user.id)
                .eq('ticket_id', ticketId)
            } catch (notifErr) {
              console.error('Error al marcar notificaciones como leídas:', notifErr)
            }
          }

          const nav = navigationRef.current
          if (nav.onNavigateToRoot) {
            nav.onNavigateToRoot('participaciones', { toastMsg })
          } else if (nav.onBack) {
            nav.onBack()
          } else if (typeof window !== 'undefined') {
            window.location.replace('/?tab=participaciones')
          }
          return
        }
      }

      // 4. Cargar invitaciones pendientes (pending_invites) exclusivamente si el usuario es el propietario
      if (isTicketOwner) {
        const { data: invitesData, error: invitesErr } = await supabase
          .from('pending_invites')
          .select('*')
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })

        if (invitesErr) console.error('Error cargando invitaciones pendientes:', invitesErr)
        const { data: ownerNotesData, error: ownerNotesErr } = await supabase
          .from('share_owner_notes')
          .select('target_type, target_id, note')
          .eq('ticket_id', ticketId)
        if (ownerNotesErr) console.error('Error cargando notas privadas del reparto:', ownerNotesErr)
        setOwnerNotes(buildOwnerNotesMap(ownerNotesData))
        const loadedInvites = invitesData || []
        setPendingInvites(loadedInvites)
        if (shareModalInvitationsRef.current.length > 0) {
          const unavailable = resolveUnavailableInviteIds(shareModalInvitationsRef.current, loadedInvites)
          setShareModalUnavailableIds((prev) =>
            prev.join(',') === unavailable.join(',') ? prev : unavailable
          )
        }
        if (
          shareModalInvitationsRef.current.length > 0 &&
          shareModalInvitationsRef.current.every((inv) =>
            shouldAutoCloseShareModal(inv.id, loadedInvites)
          )
        ) {
          setShareModalInvitations([])
        }
      } else {
        setPendingInvites([])
        setOwnerNotes({})
      }

      // 5. Cargar eventos de auditoría con perfil del actor
      const { data: auditData, error: auditErr } = await supabase
        .from('audit_events')
        .select('*, actor:profiles!audit_events_actor_id_fkey(display_name, avatar_url)')
        .eq('ticket_id', ticketId)
        .order('created_at', { ascending: false })

      if (auditErr) console.error('Error cargando eventos de auditoría:', auditErr)
      setAuditEvents((auditData as unknown as AuditEvent[]) || [])

      // 6. Verificar estado archivado del usuario para mostrar insignia en cabecera
      const { data: hideData } = await supabase
        .from('ticket_archive_hides')
        .select('ticket_id')
        .eq('ticket_id', ticketId)
        .eq('user_id', user.id)
        .maybeSingle()

      setIsArchived(!!hideData || ticketData.status === 'ARCHIVADO')

      // 6b. Cargar notas privadas del usuario autenticado (propietario o partícipe)
      const { data: userNoteData, error: userNoteErr } = await supabase
        .from('ticket_user_notes')
        .select('notes')
        .eq('ticket_id', ticketId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (userNoteErr) console.error('Error cargando notas privadas:', userNoteErr)
      setPrivateNotes(userNoteData?.notes ?? null)

      // 7. Cargar certificación digital, firmas manuscritas y eventos legales inmutables
      const [{ data: certData }, { data: hwData }, { data: legalData }] = await Promise.all([
        supabase
          .from('ticket_certifications')
          .select('*')
          .eq('ticket_id', ticketId)
          .maybeSingle(),
        supabase
          .from('ticket_handwritten_signatures')
          .select('*')
          .eq('ticket_id', ticketId)
          .order('signed_at', { ascending: true }),
        supabase
          .from('ticket_legal_events')
          .select('*')
          .eq('ticket_id', ticketId)
          .order('created_at', { ascending: true }),
      ])

      setCertification(certData || null)
      setHandwrittenSignatures(hwData || [])
      setLegalEvents(legalData || [])
    } catch (err: unknown) {
      console.error('Error al cargar detalle del décimo:', err)
      setStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al cargar los datos del décimo.',
      })
    } finally {
      setIsLoading(false)
    }
  }, [ticketId, user?.id])

  useEffect(() => {
    loadTicketDetails()

    // Suscripción Realtime a cambios de este décimo
    const channel = supabase
      .channel(`ticket-detail-${ticketId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ownership_shares', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pending_invites', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      // Firmas en tiempo real (certificado, manuscrita y eventos legales)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ticket_certifications', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ticket_handwritten_signatures', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ticket_legal_events', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'audit_events', filter: `ticket_id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tickets', filter: `id=eq.${ticketId}` },
        () => loadTicketDetails()
      )
      .subscribe()

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadTicketDetails()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      supabase.removeChannel(channel)
    }
  }, [ticketId, loadTicketDetails])

  // Sondeo ligero (4s) mientras el modal QR/código esté abierto en estado pendiente
  useEffect(() => {
    if (shareModalInvitations.length === 0) return
    const interval = setInterval(() => {
      void loadTicketDetails()
    }, 4000)
    return () => clearInterval(interval)
  }, [shareModalInvitations.length, loadTicketDetails])

  // Sincronizar automáticamente participaciones y datos legales al cambiar a la pestaña Acuerdo
  const prevActiveTabRef = useRef(activeTab)
  useEffect(() => {
    if (activeTab === 'certificacion' && prevActiveTabRef.current !== 'certificacion') {
      loadTicketDetails()
    }
    prevActiveTabRef.current = activeTab
  }, [activeTab, loadTicketDetails])

  // Capturar toast de confirmación si se viene de reclamar una participación
  useEffect(() => {
    if (typeof window !== 'undefined' && window.history.state?.claimMessage) {
      setStatusMsg({
        type: 'success',
        text: String(window.history.state.claimMessage),
      })
      const nextState = { ...window.history.state }
      delete nextState.claimMessage
      window.history.replaceState(nextState, '', window.location.href)
    }
  }, [])

  // Salida automática al renunciar a una participación
  const handleShareRenounced = useCallback(async () => {
    if (user?.id && ticketId) {
      try {
        await supabase
          .from('notifications')
          .update({ is_read: true })
          .eq('user_id', user.id)
          .eq('ticket_id', ticketId)
      } catch (notifErr) {
        console.error('Error marcando notificaciones al renunciar:', notifErr)
      }
    }

    const toastMsg =
      'Has renunciado a la participación. El décimo se ha retirado de tus participaciones.'
    if (onNavigateToRoot) {
      onNavigateToRoot('participaciones', { toastMsg })
    } else if (onBack) {
      onBack()
    } else if (typeof window !== 'undefined') {
      window.location.replace('/?tab=participaciones')
    }
  }, [user?.id, ticketId, onNavigateToRoot, onBack])

  // Navegación hacia atrás respetando el historial o derivando según rol en entradas directas
  const handleMarkShareAsSent = useCallback((inviteId: string, sharedAt: string) => {
    setPendingInvites((prev) =>
      prev.map((inv) => (inv.id === inviteId ? { ...inv, shared_at: sharedAt } : inv))
    )
    setShares((prev) =>
      prev.map((s) => (s.id === inviteId ? { ...s, shared_at: sharedAt } : s))
    )
  }, [])

  const handleBack = useCallback(() => {
    // 1. Si existe historial interno de navegación dentro de la app (idx > 0)
    const historyState = typeof window !== 'undefined' ? window.history.state : null
    const historyIdx = historyState?.idx
    const isDirectEntry = Boolean(historyState?.isDirectEntry)

    if (typeof historyIdx === 'number' && historyIdx > 0 && !isDirectEntry) {
      if (onBack) {
        onBack()
      } else if (typeof window !== 'undefined') {
        window.history.back()
      }
      return
    }

    // 2. Si se abrió directamente sin historial previo (notificación Push o enlace directo)
    const fromTab = historyState?.fromTab || historyState?.directFallbackTab
    const isParticipant = Boolean(ticket && user?.id && ticket.owner_id !== user.id)
    const targetTab: 'decimos' | 'participaciones' | 'archivados' =
      fromTab === 'participaciones' || fromTab === 'archivados'
        ? fromTab
        : isParticipant
        ? 'participaciones'
        : 'decimos'

    if (onNavigateToRoot) {
      onNavigateToRoot(targetTab)
    } else if (onBack) {
      onBack()
    } else if (typeof window !== 'undefined') {
      const search = targetTab === 'participaciones' ? '?tab=participaciones' : ''
      window.location.href = `/${search}`
    }
  }, [ticket, user?.id, onBack, onNavigateToRoot])

  if (isLoading && !ticket) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <Loader2 className="h-7 w-7 animate-spin text-lottery" />
      </div>
    )
  }

  if (!ticket) {
    return (
      <div className="text-center py-12 px-4 space-y-4 max-w-sm mx-auto">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
        <div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
            Décimo no encontrado
          </h3>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 mt-1">
            {statusMsg?.type === 'error'
              ? statusMsg.text
              : 'No se ha podido localizar el décimo o no tienes permisos para acceder a él.'}
          </p>
        </div>
        <button
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold shadow transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Volver a la lista
        </button>
      </div>
    )
  }

  const isOwner = ticket.owner_id === user?.id
  const userShare = findActiveUserShare(shares, user?.id)
  const hasActiveShare = Boolean(
    isOwner ||
      (userShare &&
        (userShare.status === 'ACEPTADA' || userShare.status === 'PENDIENTE') &&
        Number(userShare.percentage) > 0)
  )

  if (!hasActiveShare) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <Loader2 className="h-7 w-7 animate-spin text-lottery" />
      </div>
    )
  }

  const hasAcceptedThirdPartyShares = shares.some(
    (s) => s.user_id !== user?.id && s.status === 'ACEPTADA'
  )

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'LIQUIDADO':
      case 'VALIDADO':
        return 'bg-[#3A5245] text-[#FFFFFF] border-[#3A5245]'
      case 'ARCHIVADO':
        return 'bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 border-transparent'
      default:
        return 'bg-[#C5A880]/20 text-[#1D1D1F] dark:text-[#F5F5F7] border-[#C5A880]/40'
    }
  }

  const activeRepartoCount = countActiveRepartoItems(shares, pendingInvites)
  const mergedTimelineEvents = mergeAuditAndLegalEvents(auditEvents, legalEvents)
  const signedParties = computeSignedParties({
    hasCertification: Boolean(certification),
    legalEvents,
    handwrittenSignatures,
  })
  const hasCurrentUserDigitalSignature = hasActiveDigitalParticipationSignature(
    legalEvents,
    user?.id,
    userShare?.id
  )

  return (
    <div className="space-y-4 sm:space-y-6 pb-16 max-w-xl mx-auto">
      {/* 1. Cabecera */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Volver atrás"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:opacity-80 active:scale-95 transition shadow-xs shrink-0 cursor-pointer"
            title="Volver"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight truncate">
              Detalles: {String(ticket.number).padStart(5, '0')}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isArchived && ticket.status !== 'ARCHIVADO' && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums uppercase tracking-wider bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
              ARCHIVADO
            </span>
          )}
          <span
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums border uppercase tracking-wider ${getStatusBadgeStyle(
              ticket.status
            )}`}
          >
            {ticket.status}
          </span>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`flex items-center gap-2 p-3.5 rounded-2xl text-xs font-medium ${
            statusMsg.type === 'success'
              ? 'bg-[#3A5245] text-[#FFFFFF]'
              : 'bg-[#D04848] text-[#FFFFFF]'
          }`}
        >
          {statusMsg.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#C5A880]" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-[#FFFFFF]" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* 2. Pestañas de PROPIEDAD, CERTIFICACIÓN LEGAL e HISTORIAL */}
      <div ref={tabsSectionRef} className="space-y-2.5 sm:space-y-4">
        <div className="grid grid-cols-3 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10">
          <button
            type="button"
            onClick={() => setActiveTab('propiedad')}
            className={`min-h-[44px] flex items-center justify-center gap-1 px-2 sm:px-4 text-xs sm:text-sm font-bold border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'propiedad'
                ? 'border-[#C5A880] text-[#1D1D1F] dark:text-[#F5F5F7]'
                : 'border-transparent text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span>Reparto ({activeRepartoCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('certificacion')}
            className={`min-h-[44px] flex items-center justify-center gap-1 px-2 sm:px-4 text-xs sm:text-sm font-bold border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'certificacion'
                ? 'border-[#C5A880] text-[#1D1D1F] dark:text-[#F5F5F7]'
                : 'border-transparent text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>Acuerdo</span>
            {(certification || handwrittenSignatures.length > 0) && (
              <span
                aria-label="Acuerdo firmado"
                className="w-2 h-2 rounded-full bg-[#3A5245] dark:bg-[#96BFA9] shrink-0"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('historial')}
            className={`min-h-[44px] flex items-center justify-center gap-1 px-2 sm:px-4 text-xs sm:text-sm font-bold border-b-2 transition cursor-pointer whitespace-nowrap ${
              activeTab === 'historial'
                ? 'border-[#C5A880] text-[#1D1D1F] dark:text-[#F5F5F7]'
                : 'border-transparent text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Shield className="h-3.5 w-3.5 shrink-0" />
            <span>Historial ({mergedTimelineEvents.length})</span>
          </button>
        </div>

        {activeTab === 'propiedad' ? (
          <div className="space-y-3">
            <OwnershipBreakdownCard
              ticketId={ticket.id}
              ticketNumber={ticket.number}
              drawName={ticket.draw_name}
              ticketStatus={ticket.status}
              prizeAmountCents={ticket.prize_amount_cents}
              decimoCount={ticket.decimo_count}
              ticketPrice={Number(ticket.ticket_price)}
              isOwner={isOwner}
              shares={notedBreakdown.shares}
              pendingInvites={notedBreakdown.invites}
              onRefresh={loadTicketDetails}
              onRenounced={handleShareRenounced}
              autoOpenCreateShare={autoOpenCreateShare}
              onAutoOpenHandled={handleAutoOpenHandled}
              onOpenShareModal={(invites) => {
                setShareModalUnavailableIds(resolveUnavailableInviteIds(invites, pendingInvites))
                setShareModalInvitations(invites)
              }}
              hasDigitalSignatureForCurrentUser={hasCurrentUserDigitalSignature}
              isCertifiedTicket={Boolean(certification)}
              onRequireDigitalRenounce={() => {
                setActiveTab('certificacion')
                setAutoOpenRenounceModal(true)
              }}
              onOwnerCardTap={isOwner ? handleNumberBoxClick : undefined}
              onMarkShareAsSent={handleMarkShareAsSent}
              ownerSigned={signedParties.ownerSigned}
              signedShareIds={signedParties.signedShareIds}
              sharingClosed={isTicketChecked(ticket)}
            />

            {/* Tarjeta de Premio Oficial (solo si el décimo ya está premiado) */}
            {ticket.prize_amount_cents > 0 && (
              <PrizeCheckCard
                ticket={ticket}
                userShare={userShare}
                shares={shares}
                isOwner={isOwner}
                hideCheckButton={true}
                pendingInvitePercentages={
                  isOwner
                    ? pendingInvites
                        .filter((inv) => inv.status === 'PENDIENTE')
                        .map((inv) => Number(inv.percentage) || 0)
                    : []
                }
                onRefresh={loadTicketDetails}
              />
            )}

            {/* Panel Diagnóstico: Modo Prueba de Premio (propietario en DEV o 5 taps en tarjeta propietario) */}
            {isOwner && showSimulationPanel && (
              <div className="bg-white dark:bg-[#1D1D1F] border border-[#C5A880]/40 rounded-[22px] p-4 text-[#1D1D1F] dark:text-[#F5F5F7] space-y-3 shadow-xs animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-[#C5A880]/20 text-[#C5A880]">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-tight">
                        Modo Prueba de Premio
                      </h4>
                      <p className="text-[10px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                        Panel de diagnóstico
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-semibold uppercase bg-[#C5A880]/20 text-[#1D1D1F] dark:text-[#F5F5F7] tracking-wider">
                    Diagnóstico
                  </span>
                </div>

                <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 leading-relaxed">
                  Permite simular un premio oficial para validar el reparto proporcional en euros, el cobro de cotitulares y las notificaciones Web Push, o restablecer el décimo a su estado pendiente original.
                </p>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSimulatePrize(1000)}
                    disabled={isSimulating}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-98 transition shadow-xs disabled:opacity-45 cursor-pointer"
                  >
                    {isSimulating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>Simular premio (1.000 €)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetSimulation}
                    disabled={isSimulating}
                    className="py-2.5 px-3 rounded-xl bg-[#F5F5F7] dark:bg-[#2C2C2E] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:opacity-80 text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-98 transition disabled:opacity-45 cursor-pointer"
                    title="Restablecer décimo a estado pendiente sin premio"
                  >
                    {isSimulating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    <span>Restablecer</span>
                  </button>
                </div>
              </div>
            )}

            {/* Aviso de seguridad si tiene cotitulares activos */}
            {hasAcceptedThirdPartyShares && (
              <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] text-xs flex items-start gap-2.5">
                <Lock className="h-4 w-4 text-[#C5A880] shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
                  <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">Datos bloqueados:</strong> Como ya hay participantes en este décimo, no se pueden editar el número ni los datos del sorteo para evitar cambios que afecten al grupo.
                </p>
              </div>
            )}

            {/* Apartado de Notas privadas por usuario (exclusivo en Reparto) */}
            <TicketNotesCard
              notes={privateNotes}
              isOwner={isOwner}
              isAuthenticated={Boolean(user?.id)}
              onSaveNotes={async (nextNotes) => {
                if (!user?.id) return
                if (nextNotes !== null) {
                  const { error } = await supabase
                    .from('ticket_user_notes')
                    .upsert(
                      {
                        ticket_id: ticket.id,
                        user_id: user.id,
                        notes: nextNotes,
                      },
                      { onConflict: 'ticket_id,user_id' }
                    )
                  if (error) throw error
                } else {
                  const { error } = await supabase
                    .from('ticket_user_notes')
                    .delete()
                    .eq('ticket_id', ticket.id)
                    .eq('user_id', user.id)
                  if (error) throw error
                }

                setPrivateNotes(nextNotes)
                setShareSelectToast({
                  title: nextNotes ? 'Notas privadas guardadas' : 'Notas privadas eliminadas',
                  subtitle: 'Solo tú puedes ver y editar estas notas.',
                })
              }}
            />
          </div>
        ) : activeTab === 'certificacion' ? (
          <Suspense
            fallback={
              <div className="py-10 text-center text-sm text-gray-500 dark:text-gray-400">
                Cargando certificación…
              </div>
            }
          >
          <LegalCertificationTab
            ticket={ticket}
            shares={shares}
            pendingInvites={pendingInvites}
            isOwner={isOwner}
            userShare={userShare}
            certification={certification}
            handwrittenSignatures={handwrittenSignatures}
            legalEvents={legalEvents}
            auditEvents={auditEvents}
            autoOpenRenounce={autoOpenRenounceModal}
            onAutoOpenRenounceHandled={() => setAutoOpenRenounceModal(false)}
            onRefresh={loadTicketDetails}
            onRenounced={handleShareRenounced}
          />
          </Suspense>
        ) : (
          <TicketAuditTimeline
            events={mergedTimelineEvents}
            onRefresh={loadTicketDetails}
          />
        )}
      </div>

      {/* Toast flotante al acceder desde Compartir con participaciones previas */}
      {shareSelectToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 inset-x-4 max-w-sm mx-auto z-50 px-4 py-3 text-white text-xs font-semibold rounded-2xl shadow-2xl border flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-4 duration-200 bg-emerald-800 border-emerald-600"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-bold leading-snug">{shareSelectToast.title}</p>
              <p className="text-[11px] font-medium text-emerald-100/90 leading-snug">
                {shareSelectToast.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShareSelectToast(null)}
            className="p-1 text-white/80 hover:text-white transition cursor-pointer shrink-0"
            title="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {/* Modal persistente de Compartir Participación (inmune a refrescos en segundo plano) */}
      <ShareInviteModal
        isOpen={shareModalInvitations.length > 0}
        onClose={() => {
          setShareModalInvitations([])
          setShareModalUnavailableIds([])
          void loadTicketDetails()
        }}
        onInviteShared={(inviteId, sharedAt) => {
          handleMarkShareAsSent(inviteId, sharedAt)
          void loadTicketDetails()
        }}
        invitations={shareModalInvitations}
        unavailableIds={shareModalUnavailableIds}
      />
    </div>
  )
}
