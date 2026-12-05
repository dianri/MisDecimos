import React, { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, ChevronDown, Loader2, LogIn, Mail, MessageCircleQuestion, Send } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { invokeEdgeFunction } from '../lib/invokeEdgeFunction'
import { LEGAL_CONTACT_EMAIL, LEGAL_PATHS } from '../lib/legalPages'
import { TESTER_PAGE_PATH } from '../lib/testerSignup'
import { USAGE_DISCLAIMER } from '../lib/termsAndConditions'
import {
  HELP_FAQ,
  SUPPORT_CATEGORIES,
  SUPPORT_CONTACT_EMAIL,
  SUPPORT_MESSAGE_MAX_LENGTH,
  SUPPORT_SUBJECT_MAX_LENGTH,
  validateSupportMessage,
  type SupportCategory,
} from '../lib/supportMessage'

const card =
  'bg-white dark:bg-[#1D1D1F] rounded-[22px] shadow-xl shadow-black/5 dark:shadow-black/40 border border-black/[0.06] dark:border-white/[0.08] p-5 sm:p-7'
const h2 = 'text-lg font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight'
const text = 'text-[13px] leading-relaxed text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80'
const input =
  'w-full rounded-xl border border-black/10 dark:border-white/15 bg-[#F5F5F7] dark:bg-black px-3 py-2.5 text-sm text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#3A5245]/40'
const link = 'font-semibold underline text-[#3A5245] dark:text-[#C5A880]'

/** Pantalla /ayuda: preguntas frecuentes, formulario de dudas y sugerencias (con sesión) y contacto. */
export const HelpPage: React.FC = () => {
  const { session } = useAuth()
  const [openFaq, setOpenFaq] = useState<string | null>(null)
  const [category, setCategory] = useState<SupportCategory>('duda')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // campo trampa para bots
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    const previous = document.title
    document.title = 'Ayuda · Mis Décimos'
    return () => {
      document.title = previous
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSending) return
    setError(null)
    const result = validateSupportMessage({ category, subject, message })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setIsSending(true)
    try {
      await invokeEdgeFunction('support-message', {
        body: {
          category: result.category,
          subject: result.subject,
          message: result.message,
          appVersion: __APP_VERSION__,
          website,
        },
      })
      setSent(true)
      setSubject('')
      setMessage('')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#000000] px-4 py-8 transition-colors">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A5245] dark:text-[#C5A880] hover:opacity-80"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {session ? 'Volver a Mis Décimos' : 'Ir a Mis Décimos'}
        </a>

        <header className={`${card} space-y-2`}>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#3A5245]/10 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880]">
              <MessageCircleQuestion className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">Ayuda y sugerencias</h1>
              <p className="text-xs font-semibold text-[#3A5245] dark:text-[#C5A880]">Preguntas frecuentes y contacto</p>
            </div>
          </div>
          <p className={text}>
            Mira primero si tu duda está en las preguntas frecuentes. Si no, o si tienes una idea para mejorar la app,
            escríbeme desde el formulario y te responderé a tu correo.
          </p>
          <p className="text-[11px] leading-relaxed text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">{USAGE_DISCLAIMER}</p>
        </header>

        {/* Preguntas frecuentes */}
        <section className={`${card} space-y-3`} aria-labelledby="faq-title">
          <h2 id="faq-title" className={h2}>Preguntas frecuentes</h2>
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {HELP_FAQ.map((item) => {
              const isOpen = openFaq === item.id
              return (
                <div key={item.id} className="py-1">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : item.id)}
                    aria-expanded={isOpen}
                    aria-controls={`faq-${item.id}`}
                    className="w-full flex items-center justify-between gap-3 py-2.5 text-left text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] cursor-pointer"
                  >
                    <span>{item.question}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <p id={`faq-${item.id}`} className={`${text} pb-3`}>
                      {item.answer}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        </section>

        {/* Formulario de dudas y sugerencias */}
        <section id="escribir" className={`${card} space-y-3`} aria-labelledby="form-title">
          <h2 id="form-title" className={h2}>Envíame tu duda o sugerencia</h2>
          {!session ? (
            <div className="space-y-3">
              <p className={text}>
                Para enviar un mensaje necesitas iniciar sesión; así puedo responderte a tu correo y evitar envíos
                automáticos. Si no puedes entrar, escribe a{' '}
                <a href={`mailto:${SUPPORT_CONTACT_EMAIL}`} className={link}>{SUPPORT_CONTACT_EMAIL}</a>.
              </p>
              <a
                href="/"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#3A5245] text-white text-sm font-bold shadow-md hover:opacity-90 transition"
              >
                <LogIn className="h-4 w-4" />
                Iniciar sesión
              </a>
            </div>
          ) : sent ? (
            <div className="space-y-3" role="status" aria-live="polite">
              <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-4">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                <p className="text-[13px] leading-relaxed text-emerald-900 dark:text-emerald-200">
                  <strong>¡Enviado!</strong> Gracias por escribirme. Te responderé al correo con el que usas la app; si
                  tardo, mira también en la carpeta de correo no deseado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="text-xs font-semibold underline text-[#3A5245] dark:text-[#C5A880] cursor-pointer"
              >
                Enviar otro mensaje
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              <fieldset className="space-y-1.5">
                <legend className="text-xs font-semibold text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">Tipo de mensaje</legend>
                <div className="flex flex-wrap gap-2">
                  {SUPPORT_CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      aria-pressed={category === c.id}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        category === c.id
                          ? 'bg-[#3A5245] text-white border-[#3A5245]'
                          : 'bg-transparent text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 border-black/10 dark:border-white/15'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="space-y-1">
                <label htmlFor="support-subject" className="text-xs font-semibold text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
                  Asunto
                </label>
                <input
                  id="support-subject"
                  type="text"
                  value={subject}
                  maxLength={SUPPORT_SUBJECT_MAX_LENGTH}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Resume tu mensaje en pocas palabras"
                  className={input}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="support-message" className="text-xs font-semibold text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
                  Mensaje
                </label>
                <textarea
                  id="support-message"
                  value={message}
                  rows={6}
                  maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Cuéntame tu duda o tu idea. Si algo no funciona, dime qué estabas haciendo."
                  className={`${input} resize-y`}
                />
                <p className="text-right text-[11px] text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50">
                  {message.length}/{SUPPORT_MESSAGE_MAX_LENGTH}
                </p>
              </div>
              <div className="hidden" aria-hidden="true">
                <label htmlFor="support-website">Web</label>
                <input id="support-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              {error && (
                <p role="alert" className="rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-200">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-3 rounded-2xl bg-[#3A5245] text-white text-sm font-bold shadow-md hover:opacity-90 active:scale-[0.98] transition disabled:opacity-60"
              >
                {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {isSending ? 'Enviando…' : 'Enviar'}
              </button>
              <p className="text-[11px] leading-relaxed text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
                Se enviarán tu nombre, tu correo y la versión de la app para poder responderte. Más información en la{' '}
                <a href={LEGAL_PATHS.privacidad} className="underline">Política de Privacidad</a>.
              </p>
            </form>
          )}
        </section>

        {/* Contacto */}
        <section className={`${card} space-y-2`} aria-labelledby="contact-title">
          <h2 id="contact-title" className={h2}>Contacto</h2>
          <ul className={`${text} space-y-1.5`}>
            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-[#3A5245] dark:text-[#C5A880]" />
              <span>
                Dudas y sugerencias: <a href={`mailto:${SUPPORT_CONTACT_EMAIL}`} className={link}>{SUPPORT_CONTACT_EMAIL}</a>
              </span>
            </li>
            <li className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-[#3A5245] dark:text-[#C5A880]" />
              <span>
                Privacidad y datos personales: <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className={link}>{LEGAL_CONTACT_EMAIL}</a>
              </span>
            </li>
          </ul>
          <p className={`${text} pt-1`}>
            <a href={TESTER_PAGE_PATH} className={link}>Prueba la app de Android</a>
            {' · '}
            <a href={LEGAL_PATHS.privacidad} className={link}>Privacidad</a>
            {' · '}
            <a href={LEGAL_PATHS.terminos} className={link}>Términos</a>
            {' · '}
            <a href={LEGAL_PATHS['eliminar-cuenta']} className={link}>Eliminar cuenta</a>
          </p>
        </section>
      </div>
    </div>
  )
}
