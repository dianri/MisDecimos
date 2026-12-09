import React from 'react'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import {
  CURRENT_TERMS_VERSION,
  TERMS_AND_CONDITIONS_SECTIONS,
  TERMS_AND_CONDITIONS_TITLE,
  saveLocalAcceptedTermsVersion,
} from '../../lib/termsAndConditions'
import { FileText, X, CheckCircle2 } from 'lucide-react'

export interface TermsAndConditionsModalProps {
  isOpen: boolean
  onClose: () => void
  onAccept?: () => void
  readOnly?: boolean
  acceptedAt?: string | null
  acceptedVersion?: string | null
}

export const TermsAndConditionsModal: React.FC<TermsAndConditionsModalProps> = ({
  isOpen,
  onClose,
  onAccept,
  readOnly = false,
  acceptedAt = null,
  acceptedVersion = null,
}) => {
  useModalBackHandler({
    isOpen,
    onClose,
    modalKey: 'terms_and_conditions_modal',
  })

  if (!isOpen) return null

  const formattedAcceptedDate = acceptedAt
    ? new Date(acceptedAt).toLocaleDateString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-modal-title"
        className="w-full max-w-lg rounded-t-[24px] sm:rounded-[24px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh] animate-in slide-in-from-bottom-4 duration-150"
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between p-5 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#3A5245]/15 text-[#3A5245] dark:bg-[#C5A880]/15 dark:text-[#C5A880]">
              <FileText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3
                id="terms-modal-title"
                className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7] truncate"
              >
                {TERMS_AND_CONDITIONS_TITLE}
              </h3>
              <p className="text-[11px] text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
                Versión {acceptedVersion || CURRENT_TERMS_VERSION}
                {formattedAcceptedDate ? ` · Aceptados el ${formattedAcceptedDate}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar términos y condiciones"
            className="rounded-lg p-1.5 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Contenido completo de los apartados */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-xs text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 leading-relaxed">
          {TERMS_AND_CONDITIONS_SECTIONS.map((section) => (
            <section key={section.id} className="space-y-1">
              <h4 className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {section.title}
              </h4>
              <p className="whitespace-pre-line">{section.body}</p>
            </section>
          ))}
        </div>

        {/* Pie */}
        <div className="shrink-0 border-t border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white dark:bg-[#1D1D1F]">
          {!readOnly && onAccept ? (
            <button
              type="button"
              onClick={() => {
                saveLocalAcceptedTermsVersion(CURRENT_TERMS_VERSION)
                onAccept()
                onClose()
              }}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold shadow-sm active:scale-98 transition cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Aceptar y cerrar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 px-4 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/15 bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold hover:opacity-85 transition cursor-pointer"
            >
              Cerrar
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
