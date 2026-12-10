import React from 'react'
import { formatDecimoCount, normalizeDecimoCount } from '../../lib/decimoCount'
import type { Database } from '../../types/database.types'
import { Banknote, Clover, Calendar, Search, Loader2, Users, CheckCircle2, ShieldCheck, StickyNote } from 'lucide-react'
import {
  formatDrawLabel,
  isTicketChecked,
  resolvePrizeBannerTypography,
  resolveTicketCardPresentation,
} from '../../lib/ticketCardHelper'
import type { TicketSealStatus } from '../../lib/legalAuditHelper'
import { resolveListShareButton } from '../../lib/sharingRules'

type TicketRow = Database['public']['Tables']['tickets']['Row']

export interface TicketListItemCardProps {
  ticket: TicketRow
  userPercentage: number
  isOwner?: boolean
  /** Solo depositario: porcentajes del resto de participaciones e invitaciones (reparto en céntimos exacto). */
  otherPercentages?: number[]
  participantsCount?: number
  /** Personas con participación aceptada en un décimo propio: etiqueta «Compartido con N» (v1.32.0). */
  sharedWithCount?: number
  hasParticipations?: boolean
  isArchived?: boolean
  isRenounced?: boolean
  isCollected?: boolean
  isCheckingPrize?: boolean
  isTogglingCollected?: boolean
  sealStatus?: TicketSealStatus
  /** v1.41.0: notas privadas del usuario en una línea (solo si tiene). */
  notePreview?: string | null
  onClick?: (ticketId: string) => void
  onSealClick?: (ticketId: string) => void
  onShareClick?: (ticketId: string, hasParticipations: boolean) => void
  onCheckPrizeClick?: (ticket: TicketRow) => void
  onToggleCollectedClick?: (ticket: TicketRow, currentlyCollected: boolean, hasParticipations: boolean) => void
}

export const TicketListItemCard: React.FC<TicketListItemCardProps> = ({
  ticket,
  userPercentage,
  isOwner = true,
  sharedWithCount = 0,
  otherPercentages,
  hasParticipations,
  isArchived = false,
  isRenounced = false,
  isCollected: isCollectedProp = false,
  isCheckingPrize = false,
  isTogglingCollected = false,
  sealStatus,
  notePreview,
  onClick,
  onSealClick,
  onShareClick,
  onCheckPrizeClick,
  onToggleCollectedClick,
}) => {
  const {
    isPrized,
    isCheckedWithoutPrize,
    isShared,
    isCollected,
    totalPrizeFormatted,
    userPrizeFormatted,
    isUserActive,
    containerClasses,
  } = resolveTicketCardPresentation({
    prizeAmountCents: ticket.prize_amount_cents || 0,
    status: ticket.status,
    userPercentage,
    isOwner,
    otherPercentages,
    hasParticipations,
    isCollected: isCollectedProp,
    isArchived,
    isRenounced,
    lastCheckedAt: ticket.last_checked_at,
  })

  // v1.35.0: «Compartido con X» (aceptadas + pendientes), «No compartido» si ya se comprobó sin compartir
  const shareButton = resolveListShareButton({
    sharedWithCount,
    checked: isTicketChecked(ticket),
  })

  const secondaryTextClass = isPrized
    ? 'text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70'
    : 'text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60'

  const primaryTextClass = 'text-[#1D1D1F] dark:text-[#F5F5F7]'

  const decimoCount = normalizeDecimoCount(ticket.decimo_count)
  const userPrizeCents = Math.round((ticket.prize_amount_cents * userPercentage) / 100)
  const prizeTypography = resolvePrizeBannerTypography(userPrizeCents)

  return (
    <div
      onClick={(e) => {
        if ((e.target as HTMLElement | null)?.closest('button, a, [data-no-card-nav="true"]')) {
          return
        }
        onClick?.(ticket.id)
      }}
      className={containerClasses}
    >
      {/* Número de 5 dígitos como rey visual + Serie/Fracción */}
      <div className="flex items-end justify-between gap-4 py-1">
        <div>
          <div className="flex items-center gap-1">
            <p
              className={`text-4xl sm:text-[42px] font-black tracking-tight tabular-nums leading-none ${primaryTextClass}`}
            >
              {ticket.number}
            </p>
            {/* Cantidad de décimos del mismo número: solo la ve el propietario */}
            {isOwner && decimoCount > 1 && (
              <span
                title={formatDecimoCount(decimoCount)}
                aria-label={formatDecimoCount(decimoCount)}
                className={`ml-1 self-start text-sm font-bold tabular-nums ${secondaryTextClass}`}
              >
                ×{decimoCount}
              </span>
            )}
            {sealStatus?.isSigned && (
              <button
                type="button"
                data-no-card-nav="true"
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onSealClick?.(ticket.id)
                }}
                aria-label={
                  sealStatus.mode === 'digital'
                    ? 'Acuerdo firmado con certificado digital · Abrir acuerdo'
                    : 'Acuerdo firmado con firma táctil · Abrir acuerdo'
                }
                title={`${sealStatus.title} · Abrir acuerdo`}
                className="p-2 -m-1 rounded-full shrink-0 transition active:scale-90 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
              >
                {/* v1.36.0: el mismo escudo dorado para firma táctil y certificado digital */}
                <ShieldCheck className="w-6 h-6 text-[#C5A880]" strokeWidth={2.25} />
              </button>
            )}
          </div>
        </div>

        <div className={`text-right text-xs tabular-nums space-y-0.5 ${secondaryTextClass}`}>
          <p>
            Serie{' '}
            <strong className={`font-semibold ${primaryTextClass}`}>
              {ticket.serie || '001'}
            </strong>
          </p>
          <p>
            Fracción{' '}
            <strong className={`font-semibold ${primaryTextClass}`}>
              {ticket.fraccion || '01'}
            </strong>
          </p>
        </div>
      </div>

      {/* Barra de resultado tras comprobar el sorteo */}
      {isPrized ? (
        <div className="bg-[#3A5245] text-[#FFFFFF] rounded-2xl px-3.5 sm:px-4 py-3 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <Banknote className="w-5 h-5 shrink-0 text-[#C5A880]" />
            <div className="min-w-0 flex-1">
              {isUserActive ? (
                <>
                  {prizeTypography.isStacked ? (
                    <>
                      <p className={`${prizeTypography.prefixClass} text-[#FFFFFF]`}>Has ganado</p>
                      <p className={`${prizeTypography.amountClass} text-[#FFFFFF] truncate`}>
                        {userPrizeFormatted}
                      </p>
                    </>
                  ) : (
                    <p className={`${prizeTypography.amountClass} text-[#FFFFFF]`}>
                      Has ganado <span className="tabular-nums">{userPrizeFormatted}</span>
                    </p>
                  )}
                  {isShared && (
                    <p className="text-[11px] text-[#FFFFFF]/75 truncate">
                      De un total de <span className="tabular-nums">{totalPrizeFormatted}</span>
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold leading-tight text-[#FFFFFF]">
                    Décimo premiado: <span className="tabular-nums">{totalPrizeFormatted}</span>
                  </p>
                  <p className="text-[11px] text-[#FFFFFF]/80">
                    Cuota renunciada (0,00 €)
                  </p>
                </>
              )}
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-white/15 text-[#FFFFFF] shrink-0">
            {isCollected ? 'COBRADO' : 'PREMIADO'}
          </span>
        </div>
      ) : isCheckedWithoutPrize ? (
        <div className="bg-[#1D1D1F]/[0.05] dark:bg-[#F5F5F7]/[0.07] text-[#1D1D1F]/80 dark:text-[#F5F5F7]/85 border border-[#1D1D1F]/[0.08] dark:border-[#F5F5F7]/[0.10] rounded-2xl px-4 py-2.5 flex items-center gap-2.5">
          <Clover className="w-4.5 h-4.5 shrink-0 text-[#C5A880]" />
          <span className="text-xs font-semibold">No premiado</span>
        </div>
      ) : null}

      {/* Pie de Tarjeta */}
      <div
        className={`space-y-2.5 pt-3 border-t text-xs ${
          isPrized
            ? 'border-[#C5A880]/35'
            : 'border-black/[0.06] dark:border-white/[0.08]'
        }`}
      >
        <div className={`flex items-center justify-between gap-2 text-[11px] ${secondaryTextClass}`}>
          <div className="flex items-center gap-1.5 min-w-0">
            <Calendar className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{formatDrawLabel(ticket.draw_date)}</span>
          </div>

          {isOwner && shareButton.kind === 'not_shared' ? (
            <span className={`inline-flex items-center gap-1.5 py-1.5 text-[11px] font-semibold shrink-0 select-none ${secondaryTextClass}`}>
              <span>{shareButton.label}</span>
            </span>
          ) : isOwner ? (
            <button
              type="button"
              data-no-card-nav="true"
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                onShareClick?.(ticket.id, hasParticipations ?? false)
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] bg-[#C5A880]/18 hover:bg-[#C5A880]/28 active:scale-[0.98] text-[#73562E] dark:bg-[#C5A880]/18 dark:hover:bg-[#C5A880]/28 dark:text-[#E5CFA9] border border-[#C5A880]/45 font-semibold transition-all shrink-0 cursor-pointer"
            >
              {shareButton.kind === 'shared' && <Users className="w-3.5 h-3.5 shrink-0" />}
              <span>{shareButton.label}</span>
            </button>
          ) : (
            <span className={`inline-flex items-center gap-1.5 py-1.5 text-[11px] font-semibold shrink-0 select-none ${secondaryTextClass}`}>
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span>Participación</span>
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {!(isPrized || isCheckedWithoutPrize) && (
              <button
                type="button"
                data-no-card-nav="true"
                disabled={isCheckingPrize}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onCheckPrizeClick?.(ticket)
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] bg-[#3A5245]/12 hover:bg-[#3A5245]/20 active:scale-[0.98] text-[#2B3F34] dark:bg-[#3A5245]/30 dark:hover:bg-[#3A5245]/40 dark:text-[#A8CEB9] border border-[#3A5245]/25 font-semibold transition-all disabled:opacity-60 shrink-0 cursor-pointer"
              >
                {isCheckingPrize ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Search className="w-3.5 h-3.5" />
                )}
                <span>{isCheckingPrize ? 'Comprobando...' : 'Comprobar sorteo'}</span>
              </button>
            )}

            {isOwner && isPrized && (
              <button
                type="button"
                data-no-card-nav="true"
                disabled={isTogglingCollected}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleCollectedClick?.(ticket, isCollected, hasParticipations ?? false)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] active:scale-[0.98] font-semibold transition-all disabled:opacity-60 shrink-0 cursor-pointer border ${
                  isCollected
                    ? 'bg-[#3A5245] hover:bg-[#2F4338] text-[#FFFFFF] border-[#3A5245]'
                    : 'bg-[#C5A880]/18 hover:bg-[#C5A880]/28 text-[#73562E] dark:bg-[#C5A880]/18 dark:hover:bg-[#C5A880]/28 dark:text-[#E5CFA9] border-[#C5A880]/45'
                }`}
              >
                {isTogglingCollected ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isCollected ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <Banknote className="w-3.5 h-3.5" />
                )}
                <span>{isCollected ? 'Cobrado' : 'Marcar cobrado'}</span>
              </button>
            )}
          </div>

          <span className="ml-auto px-2.5 py-1 rounded-full text-[11px] font-medium tabular-nums bg-[#1D1D1F]/[0.05] dark:bg-[#F5F5F7]/[0.07] text-[#1D1D1F]/75 dark:text-[#F5F5F7]/75 shrink-0 whitespace-nowrap">
            {isOwner && userPercentage === 100
              ? '100% tuyo'
              : `Tu cuota: ${userPercentage}%`}
          </span>
        </div>

        {notePreview && (
          <div
            className={`flex items-center gap-1.5 min-w-0 text-[11px] ${secondaryTextClass}`}
            title={notePreview}
          >
            <StickyNote className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate italic" aria-label={`Notas: ${notePreview}`}>
              {notePreview}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
