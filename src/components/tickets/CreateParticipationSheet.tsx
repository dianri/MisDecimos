import React from 'react'
import { supabase } from '../../lib/supabase'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import { sortCreatedInvitations, type ShareableInviteItem } from '../../lib/shareBatchHelper'
import { computeEqualSplitPreview } from '../../lib/equalSplitPreview'
import {
  X,
  Minus,
  Plus,
  Loader2,
  AlertCircle,
  Info,
} from 'lucide-react'

export interface CreateParticipationSheetProps {
  isOpen: boolean
  ticketId: string
  ticketNumber: string
  drawName: string
  availablePercentage: number
  /** v1.39.2: importe total del registro en céntimos, para mostrar el importe de cada parte. */
  totalCents?: number
  onClose: () => void
  onEqualSplitComplete: (createdInvitations: ShareableInviteItem[]) => void
}

export const CreateParticipationSheet: React.FC<CreateParticipationSheetProps> = ({
  isOpen,
  ticketId,
  ticketNumber,
  drawName,
  availablePercentage,
  totalCents,
  onClose,
  onEqualSplitComplete,
}) => {
  useModalBackHandler({ isOpen, onClose, modalKey: 'create_participation_sheet' })

  // Modo Partes Iguales
  const [partsCount, setPartsCount] = React.useState<number>(2)
  const [ownerParticipates, setOwnerParticipates] = React.useState<boolean>(true)

  const [isLoading, setIsLoading] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  // v1.35.0: solo reparto a partes iguales. Se reinicia cada vez que se abre el sheet.
  React.useEffect(() => {
    if (isOpen) {
      setOwnerParticipates(true)
      setErrorMsg(null)
    }
  }, [isOpen])

  if (!isOpen) return null

  // Crear reparto a partes iguales
  const handleCreateEqualSplit = async () => {
    if (partsCount < 2 || partsCount > 10) return

    setIsLoading(true)
    setErrorMsg(null)

    try {
      const { data: rpcData, error } = await supabase.rpc('create_equal_split_participations', {
        p_ticket_id: ticketId,
        p_parts_count: partsCount,
        p_owner_participates: ownerParticipates,
      })

      if (error) throw error

      const rpcCreated = Array.isArray(rpcData)
        ? (rpcData as Array<{ invite_id?: string; short_code?: string; percentage?: number }>)
        : []
      const rpcIds = new Set(rpcCreated.map((r) => r.invite_id).filter(Boolean))

      // Recuperar las invitaciones recién creadas (ordenadas por Parte 2, Parte 3...)
      const { data: createdRows, error: fetchErr } = await supabase
        .from('pending_invites')
        .select('*')
        .eq('ticket_id', ticketId)
        .eq('status', 'PENDIENTE')
        .order('created_at', { ascending: true })

      if (fetchErr) {
        console.warn('No se pudieron recuperar las invitaciones recién creadas:', fetchErr)
      }

      const filteredRows = (createdRows || []).filter(
        (row) => rpcIds.size === 0 || rpcIds.has(row.id)
      )

      const mappedInvites: ShareableInviteItem[] = sortCreatedInvitations(
        filteredRows.length > 0
          ? filteredRows.map((row) => ({
              id: row.id,
              short_code: row.short_code,
              invite_token: row.invite_token,
              percentage: Number(row.percentage),
              label: row.label,
              ticketNumber,
              drawName,
            }))
          : rpcCreated.map((item, idx) => ({
              id: item.invite_id || `invite-${idx}`,
              short_code: item.short_code || '',
              invite_token: item.invite_id || `invite-${idx}`,
              percentage: Number(item.percentage || 0),
              label: `Participación ${idx + 1}`,
              ticketNumber,
              drawName,
            }))
      )

      onEqualSplitComplete(mappedInvites)
      onClose()
    } catch (err: unknown) {
      console.error('Error creando reparto a partes iguales:', err)
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al generar el reparto a partes iguales.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  // Cálculo en tiempo real para Partes Iguales (la RPC hace el reparto definitivo)
  const splitPreview = computeEqualSplitPreview({
    availablePercentage,
    partsCount,
    ownerIncluded: ownerParticipates,
    totalCents,
  })
  const partAmountLabel =
    splitPreview.partCents != null
      ? ` · ${(splitPreview.partCents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0€`
      : ''

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-sm">
      <div
        className="w-full max-w-md rounded-t-[22px] sm:rounded-[22px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-in slide-in-from-bottom duration-200"
        role="dialog"
        aria-modal="true"
      >
        {/* Cabecera Bottom Sheet (shrink-0 siempre visible arriba) */}
        <div className="flex items-center justify-between p-5 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7]/60 dark:bg-[#2C2C2E]/60 shrink-0">
          <div>
            <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Nueva Participación
            </h3>
            <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
              Disponible para repartir:{' '}
              <strong className="text-[#3A5245] dark:text-[#C5A880] tabular-nums">
                {availablePercentage}%
              </strong>
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Cuerpo central con scroll interno overscroll-contain */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-500" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Reparto a partes iguales (único modo desde v1.35.0) */}
          <div className="space-y-4">
            {/* Stepper de partes */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
                Número de partes (entre 2 y 10)
              </label>
              <div className="flex items-center justify-center gap-4 py-2 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08]">
                <button
                  type="button"
                  aria-label="Quitar una parte"
                  disabled={partsCount <= 2 || isLoading}
                  onClick={() => setPartsCount(Math.max(2, partsCount - 1))}
                  className="p-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition disabled:opacity-30 disabled:pointer-events-none shadow-xs cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>

                <span className="text-2xl font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7] w-12 text-center">
                  {partsCount}
                </span>

                <button
                  type="button"
                  aria-label="Añadir una parte"
                  disabled={partsCount >= 10 || isLoading}
                  onClick={() => setPartsCount(Math.min(10, partsCount + 1))}
                  className="p-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition disabled:opacity-30 disabled:pointer-events-none shadow-xs cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Toggle: ¿Te incluye? (activado por defecto) */}
            <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p id="equal-split-include-owner" className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  ¿Te incluye?
                </p>
                <button
                  type="button"
                  role="switch"
                  aria-labelledby="equal-split-include-owner"
                  aria-checked={ownerParticipates}
                  onClick={() => setOwnerParticipates(!ownerParticipates)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    ownerParticipates ? 'bg-[#3A5245]' : 'bg-[#1D1D1F]/20 dark:bg-[#F5F5F7]/25'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[#FFFFFF] shadow ring-0 transition duration-200 ease-in-out ${
                      ownerParticipates ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              {splitPreview.excludedNotice && (
                <p className="text-[11px] leading-relaxed text-[#73562E] dark:text-[#E5CFA9] flex items-start gap-1.5">
                  <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{splitPreview.excludedNotice}</span>
                </p>
              )}
            </div>

            {/* Previsualización en tiempo real */}
            <div className="rounded-2xl border border-[#C5A880]/40 bg-[#FCF9F3] dark:bg-[#262017] p-3.5 space-y-2 text-xs">
              <p className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">Desglose exacto del reparto</p>

              <div className="space-y-1 text-xs text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 bg-[#FFFFFF] dark:bg-[#1D1D1F] p-2.5 rounded-xl border border-[#C5A880]/20">
                <p>
                  • Tú:{' '}
                  <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {splitPreview.visibleOwnerPart}%
                    {splitPreview.visibleOwnerPart > 0 ? partAmountLabel : ''}
                  </strong>
                </p>
                {splitPreview.participationLines.map((line) => {
                  const [name, pct] = line.split(': ')
                  return (
                    <p key={line}>
                      • {name}:{' '}
                      <strong className="tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {pct}
                        {partAmountLabel}
                      </strong>
                    </p>
                  )
                })}
              </div>

              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 flex items-center gap-1">
                <Info className="h-3 w-3 shrink-0" />
                <span>El décimo se reparte una sola vez: para cambiar el reparto tendrás que eliminar antes todas las participaciones.</span>
              </p>
            </div>
          </div>
        </div>

        {/* Pie fijo con botón de acción (shrink-0 con env(safe-area-inset-bottom)) */}
        <div className="shrink-0 border-t border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-white dark:bg-[#1D1D1F] px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleCreateEqualSplit}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold shadow-sm active:scale-98 transition disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generando {partsCount} partes...</span>
              </>
            ) : (
              <span>Crear participaciones</span>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
