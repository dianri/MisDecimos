import React, { useEffect } from 'react'
import { ArrowLeft, FileText, ShieldCheck, UserX } from 'lucide-react'
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_LAST_UPDATED,
  LEGAL_PATHS,
  getLegalPageContent,
  type LegalPageKind,
} from '../lib/legalPages'

interface LegalPageProps {
  kind: LegalPageKind
}

/** Páginas públicas /privacidad, /terminos y /eliminar-cuenta, con el estilo visual de la app. */
export const LegalPage: React.FC<LegalPageProps> = ({ kind }) => {
  const content = getLegalPageContent(kind)
  const other: LegalPageKind = kind === 'privacidad' ? 'terminos' : 'privacidad'
  const otherLabel = other === 'privacidad' ? 'Política de Privacidad' : 'Términos y Condiciones'
  const Icon = kind === 'privacidad' ? ShieldCheck : kind === 'terminos' ? FileText : UserX

  useEffect(() => {
    const previous = document.title
    document.title = `${content.title} · Mis Décimos`
    return () => {
      document.title = previous
    }
  }, [content.title])

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#000000] px-4 py-8 transition-colors">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A5245] dark:text-[#C5A880] hover:opacity-80"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver a Mis Décimos
        </a>

        <article className="bg-white dark:bg-[#1D1D1F] rounded-[22px] shadow-xl shadow-black/5 dark:shadow-black/40 border border-black/[0.06] dark:border-white/[0.08] p-6 sm:p-8 space-y-6">
          <header className="space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/logo-4mills.png"
                alt=""
                className="w-11 h-11 rounded-xl object-contain shadow-sm"
                width={44}
                height={44}
              />
              <div className="w-9 h-9 rounded-xl bg-[#3A5245]/10 dark:bg-[#3A5245]/30 flex items-center justify-center text-[#3A5245] dark:text-[#C5A880]">
                <Icon className="h-4.5 w-4.5" />
              </div>
            </div>
            <h1 className="text-2xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">
              {content.title}
            </h1>
            <p className="text-[11px] font-medium text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
              Mis Décimos · Última actualización: {LEGAL_LAST_UPDATED} · Versión {content.version}
            </p>
          </header>

          <div className="space-y-5">
            {content.sections.map((section) => (
              <section key={section.id} id={section.id} className="space-y-1.5">
                <h2 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">{section.title}</h2>
                <p className="text-[13px] leading-relaxed text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
                  {section.body}
                </p>
              </section>
            ))}
          </div>

          <footer className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2 text-[12px] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
            <p>
              Contacto:{' '}
              <a
                href={`mailto:${LEGAL_CONTACT_EMAIL}`}
                className="font-semibold text-[#3A5245] dark:text-[#C5A880] underline"
              >
                {LEGAL_CONTACT_EMAIL}
              </a>
            </p>
            <p>
              Consulta también la{' '}
              <a href={LEGAL_PATHS[other]} className="font-semibold text-[#3A5245] dark:text-[#C5A880] underline">
                {otherLabel}
              </a>
              .
            </p>
          </footer>
        </article>
      </div>
    </div>
  )
}
