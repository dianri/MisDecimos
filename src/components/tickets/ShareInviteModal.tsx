import React, { useState, useEffect, useMemo, useRef } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import { supabase } from '../../lib/supabase'
import { X, Copy, Check, Share2, MessageCircle, ClipboardCheck, CheckCircle2, QrCode, KeyRound } from 'lucide-react'
import {
  buildInviteShareUrl,
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
} from '../../lib/shareHelper'
import {
  computeShareGuideProgress,
  findNextSendableInviteIndex,
  type ShareableInviteItem,
  computeShareQrSize,
} from '../../lib/shareBatchHelper'
import { getShareDisplayName } from '../../lib/shareDisplayHelper'
import { APP_PUBLIC_ORIGIN } from '../../lib/appDomain'

export interface ShareInviteModalProps {
  isOpen: boolean
  onClose: () => void
  invite?: ShareableInviteItem | null
  invitations?: ShareableInviteItem[]
  onInviteShared?: (inviteId: string, sharedAt: string) => void
  /** v1.38.0: invitaciones del lote que ya no están pendientes (reclamadas, rechazadas o eliminadas). */
  unavailableIds?: string[]
}

export const ShareInviteModal: React.FC<ShareInviteModalProps> = ({
  isOpen,
  onClose,
  invite,
  invitations,
  onInviteShared,
  unavailableIds,
}) => {
  const effectiveInvites = useMemo(() => {
    if (invitations && invitations.length > 0) return invitations
    return invite ? [invite] : []
  }, [invitations, invite])

  const inviteBatchKey = effectiveInvites.map((item) => item.id).join(',')

  const [currentIndex, setCurrentIndex] = useState(0)
  const [sharedIds, setSharedIds] = useState<Set<string>>(() => new Set())
  const [copied, setCopied] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const [whatsappCopiedNotice, setWhatsappCopiedNotice] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const whatsappTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // v1.39.0: el QR se ajusta a la altura disponible para verse siempre entero
  const headerRef = useRef<HTMLDivElement>(null)
  const batchRef = useRef<HTMLDivElement>(null)
  const footerRef = useRef<HTMLDivElement>(null)
  const pillsRef = useRef<HTMLDivElement>(null)
  const [qrSize, setQrSize] = useState(180)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      if (whatsappTimerRef.current) clearTimeout(whatsappTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0)
      setSharedIds(new Set())
      setCopied(false)
      setShowCode(false)
      setWhatsappCopiedNotice(false)
    }
  }, [isOpen, inviteBatchKey])

  const unavailableKey = (unavailableIds || []).join(',')
  const unavailableSet = useMemo(
    () => new Set(unavailableKey ? unavailableKey.split(',') : []),
    [unavailableKey]
  )

  const activeInvite = effectiveInvites[currentIndex] || effectiveInvites[0] || null
  const activeId = activeInvite?.id ?? null

  // v1.38.0: si la invitación en pantalla se reclama (p. ej. con el QR) o deja de estar pendiente,
  // se pasa sola a la siguiente para no enviarla por WhatsApp por error.
  useEffect(() => {
    if (!isOpen || !activeId || !unavailableSet.has(activeId)) return
    const nextIdx = findNextSendableInviteIndex(effectiveInvites, sharedIds, unavailableSet, currentIndex)
    if (nextIdx !== null && nextIdx !== currentIndex) {
      setCurrentIndex(nextIdx)
      setCopied(false)
      setShowCode(false)
    }
  }, [isOpen, activeId, unavailableSet, effectiveInvites, sharedIds, currentIndex])

  useModalBackHandler({ isOpen: isOpen && !!activeInvite, onClose, modalKey: 'share_invite_modal' })

  if (!isOpen || !activeInvite) return null

  const isBatchMode = effectiveInvites.length > 1
  const progress = computeShareGuideProgress(effectiveInvites, sharedIds, unavailableSet)
  const allShared = isBatchMode && progress.allDone
  const isActiveUnavailable = unavailableSet.has(activeInvite.id)

  const origin =
    typeof window !== 'undefined' ? window.location.origin : APP_PUBLIC_ORIGIN
  const shareUrl = buildInviteShareUrl(activeInvite.invite_token, origin)

  const messageText = buildWhatsAppShareMessage({
    percentage: activeInvite.percentage,
    ticketNumber: activeInvite.ticketNumber,
    drawName: activeInvite.drawName,
    shortCode: activeInvite.short_code,
    shareUrl,
  })

  const markCurrentSharedAndAdvance = () => {
    const nextShared = new Set(sharedIds)
    nextShared.add(activeInvite.id)
    setSharedIds(nextShared)

    const nowIso = new Date().toISOString()
    onInviteShared?.(activeInvite.id, nowIso)
    void Promise.all([
      supabase
        .from('pending_invites')
        .update({ shared_at: nowIso })
        .eq('id', activeInvite.id)
        .then(({ error }) => {
          if (error) console.error('Error actualizando shared_at en pending_invites:', error)
        }),
      supabase
        .from('ownership_shares')
        .update({ shared_at: nowIso })
        .eq('id', activeInvite.id)
        .then(({ error }) => {
          if (error) console.error('Error actualizando shared_at en ownership_shares:', error)
        }),
    ])

    if (isBatchMode) {
      const nextIdx = findNextSendableInviteIndex(effectiveInvites, nextShared, unavailableSet, currentIndex)
      if (nextIdx !== null) {
        setCurrentIndex(nextIdx)
        setCopied(false)
        setShowCode(false)
      }
    }
  }

  const handleCopyCode = async () => {
    if (isActiveUnavailable) return
    markCurrentSharedAndAdvance()
    try {
      await navigator.clipboard.writeText(activeInvite.short_code)
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback
    }
  }

  const handleShareWhatsApp = async () => {
    if (isActiveUnavailable) return
    markCurrentSharedAndAdvance()
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(messageText)
        setWhatsappCopiedNotice(true)
        if (whatsappTimerRef.current) clearTimeout(whatsappTimerRef.current)
        whatsappTimerRef.current = setTimeout(() => setWhatsappCopiedNotice(false), 6000)
      }
    } catch {
      // Si el portapapeles no está disponible, continuar con la apertura
    }

    const whatsappUrl = buildWhatsAppShareUrl(messageText)
    window.open(whatsappUrl, '_blank')
  }

  const handleShareSystem = async () => {
    if (isActiveUnavailable) return
    if (navigator.share) {
      markCurrentSharedAndAdvance()
      try {
        await navigator.share({
          title: `Participación de Lotería (${activeInvite.percentage}%)`,
          text: messageText,
          url: shareUrl,
        })
        return
      } catch {
        // Fallback a WhatsApp
      }
    }
    await handleShareWhatsApp()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <QrSizeObserver
        refs={[headerRef, batchRef, footerRef]}
        onSize={setQrSize}
      />
      <SelectedPillScroller containerRef={pillsRef} selectedIndex={currentIndex} />
      <div
        className="w-full max-w-sm rounded-[22px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90dvh]"
        role="dialog"
        aria-modal="true"
      >
        {/* Cabecera (shrink-0) */}
        <div ref={headerRef} className="flex items-center justify-between p-5 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7]/60 dark:bg-[#2C2C2E]/60 shrink-0">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3A5245] text-white shadow-xs">
              <Share2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Compartir Participación
              </h3>
              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                Cuota del {activeInvite.percentage}% {activeInvite.label ? `· ${activeInvite.label}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selector de lote (solo cuando invitations.length > 1) */}
        {isBatchMode && (
          <div ref={batchRef} className="px-4 py-3 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7]/40 dark:bg-[#2C2C2E]/40 space-y-2 shrink-0">
            {/* v1.38.0: guía paso a paso, una persona por envío */}
            <div className="space-y-1.5">
              <p className="text-[12px] font-bold text-[#1D1D1F] dark:text-[#F5F5F7] text-center leading-snug">
                {allShared
                  ? 'Todas las participaciones están enviadas'
                  : `Participación ${currentIndex + 1} de ${effectiveInvites.length}: elige una sola persona en WhatsApp`}
              </p>
              <div
                className="h-1.5 w-full rounded-full bg-[#1D1D1F]/10 dark:bg-[#F5F5F7]/10 overflow-hidden"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                aria-label="Participaciones enviadas"
              >
                <div
                  className="h-full rounded-full bg-[#3A5245] dark:bg-[#C5A880] transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <p className="text-[10px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 text-center">
                {progress.done} de {progress.total} enviadas · cada persona recibe su propio enlace
              </p>
            </div>
            {/* v1.39.0: una sola fila que se desliza en horizontal (no empuja el QR hacia abajo) */}
            <div
              ref={pillsRef}
              className="flex items-center gap-1.5 flex-nowrap overflow-x-auto overscroll-x-contain -mx-4 px-4 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {effectiveInvites.map((item, idx) => {
                const isSelected = idx === currentIndex
                const isItemShared = sharedIds.has(item.id)
                const isItemClaimed = unavailableSet.has(item.id)
                const pillLabel = getShareDisplayName(item, idx)
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isItemClaimed}
                    onClick={() => {
                      setCurrentIndex(idx)
                      setCopied(false)
                      setShowCode(false)
                    }}
                    data-pill-index={idx}
                    className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer border disabled:cursor-default ${
                      isItemClaimed
                        ? 'bg-[#1D1D1F]/[0.04] dark:bg-[#F5F5F7]/[0.06] text-[#1D1D1F]/45 dark:text-[#F5F5F7]/45 border-transparent'
                        : isSelected
                        ? 'bg-[#C5A880] text-[#1D1D1F] border-[#C5A880] shadow-xs'
                        : isItemShared
                        ? 'bg-[#3A5245]/12 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#96BFA9] border-[#3A5245]/30'
                        : 'bg-white dark:bg-[#1D1D1F] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 hover:border-[#C5A880]/60'
                    }`}
                  >
                    {(isItemShared || isItemClaimed) && <Check className="h-3 w-3 shrink-0" />}
                    <span>{pillLabel}</span>
                    {isItemClaimed ? (
                      <span className="font-medium">· Reclamada</span>
                    ) : isItemShared ? (
                      <span className="font-medium">· Enviada</span>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Cuerpo scrolleable: QR y Código de 6 dígitos mutuamente excluyentes */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-center">
          {!showCode ? (
            <div className="flex flex-col items-center justify-center space-y-2 animate-in fade-in duration-150">
              <div className="p-3 bg-white rounded-2xl border border-[#1D1D1F]/10 shadow-sm inline-block">
                <QRCodeSVG
                  value={shareUrl}
                  size={qrSize}
                  level="M"
                  includeMargin={false}
                  imageSettings={{
                    src: '/logo-4mills.png',
                    x: undefined,
                    y: undefined,
                    height: Math.round(qrSize * 0.18),
                    width: Math.round(qrSize * 0.18),
                    excavate: true,
                  }}
                />
              </div>
              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                El invitado puede escanear este código con su móvil
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#C5A880]/50 bg-[#C5A880]/15 p-5 space-y-2 relative animate-in fade-in duration-150">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
                Código de Invitación (6 dígitos)
              </span>
              <div className="flex items-center justify-center gap-3">
                <span className="text-3xl font-black tabular-nums tracking-[0.25em] text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {activeInvite.short_code}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="p-2 rounded-xl bg-white dark:bg-[#2C2C2E] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:opacity-80 active:scale-95 transition shadow-xs cursor-pointer"
                  title="Copiar código"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-[#3A5245] dark:text-[#C5A880]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
              {copied && (
                <p className="text-[10px] font-semibold text-[#3A5245] dark:text-[#C5A880] animate-in fade-in">
                  ¡Código copiado al portapapeles!
                </p>
              )}
            </div>
          )}
        </div>

        {/* Botones de Compartir y feedback fijos abajo (shrink-0) */}
        <div ref={footerRef} className="shrink-0 border-t border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-white dark:bg-[#1D1D1F] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2">
          {allShared && (
            <div className="rounded-xl bg-[#3A5245]/12 dark:bg-[#3A5245]/30 border border-[#3A5245]/30 px-3 py-2 flex items-center gap-2 text-left">
              <CheckCircle2 className="h-4 w-4 text-[#3A5245] dark:text-[#96BFA9] shrink-0" />
              <span className="text-[11px] font-semibold text-[#3A5245] dark:text-[#96BFA9]">
                Todas las invitaciones han sido compartidas
              </span>
            </div>
          )}

          {whatsappCopiedNotice && (
            <div className="rounded-xl bg-[#3A5245]/10 dark:bg-[#3A5245]/25 border border-[#3A5245]/30 p-2.5 text-left animate-in fade-in slide-in-from-bottom-2 duration-200">
              <div className="flex items-start gap-2">
                <ClipboardCheck className="h-4 w-4 text-[#3A5245] dark:text-[#C5A880] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="text-[11px] font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Abriendo WhatsApp… Mensaje copiado
                  </p>
                  <p className="text-[10px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 leading-snug">
                    Mensaje completo copiado al portapapeles. Si WhatsApp Escritorio solo pega el enlace, usa <strong>Pegar (Ctrl+V / ⌘V)</strong> para incluir los detalles y el código de 6 dígitos.
                  </p>
                </div>
              </div>
            </div>
          )}

          {isActiveUnavailable && !allShared && (
            <p className="text-[11px] font-semibold text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
              Esta participación ya se ha reclamado: no hace falta enviarla.
            </p>
          )}

          <button
            type="button"
            onClick={handleShareWhatsApp}
            disabled={isActiveUnavailable}
            className="disabled:opacity-40 disabled:pointer-events-none w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold shadow-sm active:scale-98 transition cursor-pointer"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Enviar por WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleShareSystem}
            disabled={isActiveUnavailable}
            className="disabled:opacity-40 disabled:pointer-events-none w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:opacity-85 active:scale-98 transition cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>Otras aplicaciones del sistema</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCode((prev) => !prev)}
            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-transparent text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 text-xs font-semibold hover:bg-black/[0.03] dark:hover:bg-white/[0.05] active:scale-98 transition cursor-pointer"
          >
            {showCode ? <QrCode className="h-3.5 w-3.5" /> : <KeyRound className="h-3.5 w-3.5" />}
            <span>{showCode ? 'Mostrar QR' : 'Mostrar código'}</span>
          </button>

          {allShared && (
            <button
              type="button"
              onClick={onClose}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#3A5245] hover:bg-[#2F4338] text-[#FFFFFF] text-xs font-semibold shadow-sm active:scale-98 transition cursor-pointer"
            >
              <span>Listo</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// Cuerpo del QR: relleno (40) + marco (26) + texto inferior (~26) + separación (8)
const QR_BODY_EXTRA_PX = 100
// Margen exterior del modal (p-4 arriba y abajo)
const MODAL_OUTER_PADDING_PX = 32

/** v1.39.0: recalcula el lado del QR al cambiar la pantalla o las partes fijas del modal. */
function QrSizeObserver({
  refs,
  onSize,
}: {
  refs: React.RefObject<HTMLDivElement | null>[]
  onSize: (size: number) => void
}) {
  useEffect(() => {
    if (typeof window === 'undefined') return
    const measure = () => {
      const fixed = refs.reduce((acc, r) => acc + (r.current?.offsetHeight ?? 0), 0)
      const viewport = window.visualViewport?.height ?? window.innerHeight
      onSize(
        computeShareQrSize({
          viewportHeight: viewport - MODAL_OUTER_PADDING_PX,
          fixedHeight: fixed + QR_BODY_EXTRA_PX,
        })
      )
    }
    measure()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null
    refs.forEach((r) => r.current && ro?.observe(r.current))
    window.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/** v1.39.0: mantiene visible la pastilla de la participación activa en la fila deslizable. */
function SelectedPillScroller({
  containerRef,
  selectedIndex,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>
  selectedIndex: number
}) {
  useEffect(() => {
    const el = containerRef.current?.querySelector<HTMLElement>(`[data-pill-index="${selectedIndex}"]`)
    el?.scrollIntoView?.({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [containerRef, selectedIndex])
  return null
}
