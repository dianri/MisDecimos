import React, { useState } from 'react'
import { FileText, Loader2, LogOut } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { supabase } from '../../lib/supabase'
import {
  CURRENT_TERMS_VERSION,
  TERMS_AND_CONDITIONS_SECTIONS,
  TERMS_AND_CONDITIONS_TITLE,
  getLocalAcceptedTermsVersion,
  needsTermsReacceptance,
  saveLocalAcceptedTermsVersion,
} from '../../lib/termsAndConditions'
import { LEGAL_PATHS } from '../../lib/legalPages'

/**
 * v1.41.0: si los Términos cambian de versión, quien ya tenía sesión debe aceptarlos de nuevo
 * antes de seguir usando la app (una sola vez por versión). Sin aceptar solo puede cerrar sesión.
 */
export const TermsReacceptanceGate: React.FC = () => {
  const { user, profile, refreshProfile, signOut } = useAuth()
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [acceptedNow, setAcceptedNow] = useState(false)

  if (acceptedNow || !user?.id || !needsTermsReacceptance(profile, getLocalAcceptedTermsVersion())) {
    return null
  }

  const handleAccept = async () => {
    setIsSaving(true)
    setError(null)
    try {
      const { error: updErr } = await supabase
        .from('profiles')
        .update({ terms_accepted_at: new Date().toISOString(), terms_version: CURRENT_TERMS_VERSION })
        .eq('id', user.id)
      if (updErr) throw updErr
      saveLocalAcceptedTermsVersion(CURRENT_TERMS_VERSION)
      setAcceptedNow(true)
      await refreshProfile()
    } catch {
      setError('No se ha podido guardar la aceptación. Revisa la conexión e inténtalo de nuevo.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[45] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-reaccept-title"
        className="w-full max-w-lg rounded-t-[24px] sm:rounded-[24px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
      >
        <div className="flex items-center gap-2.5 p-5 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shrink-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#3A5245]/15 text-[#3A5245] dark:bg-[#C5A880]/15 dark:text-[#C5A880]">
            <FileText className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h3 id="terms-reaccept-title" className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Hemos actualizado los {TERMS_AND_CONDITIONS_TITLE}
            </h3>
            <p className="text-[11px] text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
              Para seguir usando Mis Décimos, léelos y acéptalos.
            </p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 text-xs text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 leading-relaxed">
          {TERMS_AND_CONDITIONS_SECTIONS.map((section) => (
            <section key={section.id} className="space-y-1">
              <h4 className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">{section.title}</h4>
              <p className="whitespace-pre-line">{section.body}</p>
            </section>
          ))}
          <p>
            También hemos actualizado la{' '}
            <a href={LEGAL_PATHS.privacidad} target="_blank" rel="noopener noreferrer" className="font-semibold underline text-[#3A5245] dark:text-[#C5A880]">
              Política de Privacidad
            </a>
            .
          </p>
        </div>

        <div className="shrink-0 border-t border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2">
          {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleAccept()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold shadow-sm transition disabled:opacity-60"
          >
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            Acepto los Términos y Condiciones
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void signOut()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-semibold text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70"
          >
            <LogOut className="h-4 w-4" />
            No acepto, cerrar sesión
          </button>
        </div>
      </div>
    </div>
  )
}
