import React, { useEffect, useId } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, Trash2 } from 'lucide-react'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import type { ConfirmDialogIcon, ConfirmDialogVariant } from '../../lib/confirmDialogs'

export interface ConfirmActionModalProps {
  isOpen: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  variant?: ConfirmDialogVariant
  icon?: ConfirmDialogIcon
  isLoading?: boolean
  modalKey?: string
  onConfirm: () => void | Promise<void>
  onClose: () => void
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  variant = 'danger',
  icon,
  isLoading = false,
  modalKey = 'confirm_action_modal',
  onConfirm,
  onClose,
}) => {
  const titleId = useId()
  const descId = useId()

  useModalBackHandler({
    isOpen,
    onClose: () => {
      if (!isLoading) onClose()
    },
    modalKey,
  })

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, isLoading, onClose])

  if (!isOpen) return null

  const resolvedIcon: ConfirmDialogIcon = icon ?? (variant === 'danger' ? 'trash' : 'info')
  const isDanger = variant === 'danger'

  const IconComponent =
    resolvedIcon === 'trash'
      ? Trash2
      : resolvedIcon === 'warning'
      ? AlertTriangle
      : CheckCircle2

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
        aria-describedby={descId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#1C1C1E] shadow-2xl p-6 animate-in zoom-in-95 duration-150"
      >
        <div className="flex flex-col items-center text-center">
          <div
            className={`w-12 h-12 rounded-full flex items-center justify-center mb-4 ${
              isDanger
                ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                : 'bg-[#3A5245]/10 text-[#3A5245] dark:bg-[#C5A880]/15 dark:text-[#C5A880]'
            }`}
          >
            <IconComponent className="w-6 h-6" />
          </div>

          <h3
            id={titleId}
            className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7] leading-snug"
          >
            {title}
          </h3>

          <p
            id={descId}
            className="mt-2 text-sm text-gray-600 dark:text-gray-300 leading-relaxed"
          >
            {description}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={isLoading}
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl font-semibold text-sm bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-white/10 dark:hover:bg-white/15 dark:text-gray-200 transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void onConfirm()}
            className={`min-h-[44px] px-4 py-2.5 rounded-2xl font-semibold text-sm transition active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center justify-center gap-2 cursor-pointer ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-[#3A5245] hover:bg-[#2F4338] text-white dark:bg-[#C5A880] dark:hover:bg-[#B8986E] dark:text-[#1D1D1F]'
            }`}
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
