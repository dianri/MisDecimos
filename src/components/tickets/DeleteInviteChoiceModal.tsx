import React, { useEffect, useId } from 'react'
import { Loader2, Trash2, Undo2, Users } from 'lucide-react'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import type { DeleteInviteMode, DeleteInviteOption } from '../../lib/sharingRules'

interface DeleteInviteChoiceModalProps {
  isOpen: boolean
  inviteName: string
  options: DeleteInviteOption[]
  loadingMode: DeleteInviteMode | null
  onChoose: (mode: DeleteInviteMode) => void | Promise<void>
  onClose: () => void
}

/**
 * v1.35.0 · Eliminar una invitación pendiente: el propietario elige si recupera el porcentaje
 * o lo reparte a partes iguales entre todos.
 */
export const DeleteInviteChoiceModal: React.FC<DeleteInviteChoiceModalProps> = ({
  isOpen,
  inviteName,
  options,
  loadingMode,
  onChoose,
  onClose,
}) => {
  const titleId = useId()
  const isLoading = loadingMode !== null

  useModalBackHandler({
    isOpen,
    onClose: () => {
      if (!isLoading) onClose()
    },
    modalKey: 'delete_invite_choice_modal',
  })

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isLoading, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isLoading) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1C1C1E] shadow-2xl p-6 animate-in zoom-in-95 duration-150"
      >
        <div className="flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full flex items-center justify-center mb-4 bg-red-500/10 text-red-600 dark:text-red-400">
            <Trash2 className="w-6 h-6" />
          </div>
          <h3 id={titleId} className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-snug">
            Eliminar «{inviteName}»
          </h3>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            ¿Qué quieres hacer con su porcentaje?
          </p>
        </div>

        <div className="mt-5 space-y-2.5">
          {options.map((opt) => {
            const Icon = opt.mode === 'recuperar' ? Undo2 : Users
            return (
              <button
                key={opt.mode}
                type="button"
                disabled={isLoading}
                onClick={() => void onChoose(opt.mode)}
                className="w-full min-h-[56px] text-left px-4 py-3 rounded-2xl border border-[#1D1D1F]/10 dark:border-white/10 bg-[#F5F5F7] dark:bg-white/[0.06] hover:bg-[#C5A880]/15 dark:hover:bg-[#C5A880]/15 transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center gap-3 cursor-pointer"
              >
                {loadingMode === opt.mode ? (
                  <Loader2 className="w-5 h-5 animate-spin shrink-0 text-[#3A5245] dark:text-[#C5A880]" />
                ) : (
                  <Icon className="w-5 h-5 shrink-0 text-[#3A5245] dark:text-[#C5A880]" />
                )}
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {opt.title}
                  </span>
                  <span className="block text-xs text-gray-600 dark:text-gray-300 leading-snug">
                    {opt.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          disabled={isLoading}
          onClick={onClose}
          className="mt-4 w-full min-h-[44px] px-4 py-2.5 rounded-2xl font-semibold text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}
