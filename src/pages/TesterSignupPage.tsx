import React, { useEffect, useState } from 'react'
import {
  ArrowLeft,
  BellRing,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PenLine,
  PlusSquare,
  Send,
  Share,
  Smartphone,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { extractFunctionErrorMessage } from '../lib/edgeFunctionError'
import { LEGAL_PATHS } from '../lib/legalPages'
import { APP_PUBLIC_ORIGIN } from '../lib/appDomain'
import {
  PLAY_STORE_URL,
  PLAY_TESTING_URL,
  TESTER_NAME_MAX_LENGTH,
  TESTING_REQUIRED_DAYS,
  isGmailAddress,
  validateTesterSignup,
} from '../lib/testerSignup'

const card =
  'bg-white dark:bg-[#1D1D1F] rounded-[22px] shadow-xl shadow-black/5 dark:shadow-black/40 border border-black/[0.06] dark:border-white/[0.08] p-5 sm:p-7'
const h2 = 'text-lg font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight'
const text = 'text-[13px] leading-relaxed text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80'
const primaryBtn =
  'inline-flex items-center justify-center gap-2 w-full sm:w-auto px-5 py-3 rounded-2xl bg-[#3A5245] text-white text-sm font-bold shadow-md hover:opacity-90 active:scale-[0.98] transition'

const StepNumber: React.FC<{ n: number }> = ({ n }) => (
  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#3A5245] text-white text-sm font-extrabold">
    {n}
  </div>
)

const Shot: React.FC<{ src: string; alt: string; narrow?: boolean }> = ({ src, alt, narrow }) => (
  <img
    src={src}
    alt={alt}
    loading="lazy"
    className={`rounded-2xl border border-black/10 dark:border-white/10 shadow-sm bg-white ${narrow ? 'w-40 sm:w-48' : 'w-full max-w-sm'}`}
  />
)

/** Página pública /testers: cómo instalar la app de prueba (Android), cómo usarla en iPhone y formulario para apuntarse. */
export const TesterSignupPage: React.FC = () => {
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [hasAndroid, setHasAndroid] = useState(false)
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false)
  const [website, setWebsite] = useState('') // campo trampa para bots
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    const previous = document.title
    document.title = 'Hazte tester · Mis Décimos'
    return () => {
      document.title = previous
    }
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const result = validateTesterSignup({ email, name, hasAndroid, acceptedPrivacy })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setIsSending(true)
    try {
      const { error: fnError } = await supabase.functions.invoke('tester-signup', {
        body: { email: result.email, name: result.name, hasAndroid, acceptedPrivacy, website },
      })
      if (fnError) {
        setError(await extractFunctionErrorMessage(fnError, 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.'))
        return
      }
      setSent(true)
    } catch {
      setError('No se ha podido enviar. Revisa tu conexión e inténtalo de nuevo.')
    } finally {
      setIsSending(false)
    }
  }

  const showGmailHint = email.includes('@') && !isGmailAddress(email)

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#000000] px-4 py-8 transition-colors">
      <div className="w-full max-w-2xl mx-auto space-y-5">
        <a
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3A5245] dark:text-[#C5A880] hover:opacity-80"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Ir a Mis Décimos
        </a>

        {/* Cabecera */}
        <header className={`${card} space-y-3`}>
          <div className="flex items-center gap-3">
            <img src="/logo-4mills.png" alt="" className="w-12 h-12 rounded-xl object-contain shadow-sm" width={48} height={48} />
            <div>
              <h1 className="text-2xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">
                Prueba Mis Décimos
              </h1>
              <p className="text-xs font-semibold text-[#3A5245] dark:text-[#C5A880]">Programa de testers · Android</p>
            </div>
          </div>
          <p className={text}>
            Mis Décimos guarda en tu móvil los décimos de lotería y te ayuda a repartir participaciones con familia y
            amigos, sin papeles ni fotos perdidas por el chat. Para publicarla en Google Play necesitamos personas que la
            prueben durante {TESTING_REQUIRED_DAYS} días. ¡Gracias por echar una mano!
          </p>
          <nav className="flex flex-wrap gap-2 pt-1 text-xs font-bold">
            <a href="#instalar" className="px-3 py-1.5 rounded-full bg-[#3A5245] text-white">Ya me has añadido: instalar</a>
            <a href="#apuntarme" className="px-3 py-1.5 rounded-full bg-[#C5A880]/25 text-[#5C4A2E] dark:text-[#E6D3B3]">Quiero apuntarme</a>
            <a href="#iphone" className="px-3 py-1.5 rounded-full bg-black/5 dark:bg-white/10 text-[#1D1D1F] dark:text-[#F5F5F7]">Tengo iPhone</a>
          </nav>
        </header>

        {/* 1. Instalar (ya añadido) */}
        <section id="instalar" className={`${card} space-y-5 scroll-mt-4`}>
          <div className="space-y-1">
            <h2 className={h2}>¿Ya te he añadido como tester? Instálala así</h2>
            <p className={text}>
              Hazlo desde tu móvil Android y con la <strong>misma cuenta de Google (Gmail)</strong> que me diste.
            </p>
          </div>

          <div className="space-y-3">
            <div className="flex gap-3">
              <StepNumber n={1} />
              <div className="space-y-3 min-w-0">
                <p className={text}>
                  Abre el enlace de la prueba y pulsa el botón azul <strong>«Become a tester»</strong> (o «Convertirse en
                  tester»).
                </p>
                <a href={PLAY_TESTING_URL} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                  <Users className="h-4 w-4" /> Unirme a la prueba <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                </a>
                <Shot src="/testers/paso1-unirse.webp" alt="Página de Google Play con el botón «Become a tester»" />
              </div>
            </div>
          </div>

          <div className="flex gap-3">
            <StepNumber n={2} />
            <div className="space-y-3 min-w-0">
              <p className={text}>
                Verás el mensaje verde <strong>«You are a tester»</strong>. Ya estás dentro: ahora instala la app desde
                Google Play.
              </p>
              <Shot src="/testers/paso2-eres-tester.webp" alt="Mensaje «You are a tester» de Google Play" />
            </div>
          </div>

          <div className="flex gap-3">
            <StepNumber n={3} />
            <div className="space-y-3 min-w-0">
              <p className={text}>
                Pulsa <strong>Instalar</strong>. En Google Play aparecerá como <strong>«Mis Décimos (acceso
                anticipado)»</strong>. Si te dice que no existe, espera unos minutos y vuelve a probar.
              </p>
              <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                <Smartphone className="h-4 w-4" /> Instalar desde Google Play <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              </a>
              <Shot src="/testers/paso3-instalar.webp" alt="Ficha de Google Play de Mis Décimos (acceso anticipado)" />
            </div>
          </div>

          <div className="flex gap-3">
            <StepNumber n={4} />
            <div className="space-y-1 min-w-0">
              <p className={text}>
                Ábrela, entra con tu correo y pruébala. Lo único importante:{' '}
                <strong>no la desinstales durante {TESTING_REQUIRED_DAYS} días</strong>. Si la usas y me cuentas qué te
                parece, ¡mejor aún!
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 text-amber-900 dark:text-amber-200 p-3">
            Si el enlace del paso 1 te da error, es que tu correo aún no está en la lista de testers. Apúntate abajo y te
            aviso cuando esté listo.
          </p>
        </section>

        {/* 2. Qué es */}
        <section className={`${card} space-y-4`}>
          <h2 className={h2}>¿Para qué sirve Mis Décimos?</h2>
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {[
              { Icon: Camera, t: 'Escaneas el décimo y queda guardado en tu móvil.' },
              { Icon: Users, t: 'Compartes un porcentaje con quien quieras y cada uno ve su parte.' },
              { Icon: BellRing, t: 'Te avisa sola si tu décimo tiene premio y cuánto te toca.' },
              { Icon: PenLine, t: 'Quien guarda el décimo puede firmar la custodia para que todo quede claro.' },
            ].map(({ Icon, t }) => (
              <li key={t} className="flex gap-2.5 items-start p-3 rounded-2xl bg-[#3A5245]/[0.06] dark:bg-white/[0.04]">
                <Icon className="h-4.5 w-4.5 shrink-0 text-[#3A5245] dark:text-[#C5A880] mt-0.5" />
                <span className="text-[13px] text-[#1D1D1F]/85 dark:text-[#F5F5F7]/85">{t}</span>
              </li>
            ))}
          </ul>
          <div className="flex gap-3 justify-center">
            <Shot narrow src="/testers/app-decimos.webp" alt="Lista de décimos en la app (datos de ejemplo)" />
            <Shot narrow src="/testers/app-reparto.webp" alt="Reparto de participaciones de un décimo (datos de ejemplo)" />
          </div>
          <p className="text-[11px] text-center text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50">Capturas con datos de ejemplo.</p>
        </section>

        {/* 3. Apuntarse */}
        <section id="apuntarme" className={`${card} space-y-4 scroll-mt-4`}>
          <div className="space-y-1">
            <h2 className={h2}>¿Aún no estás en la lista? Apúntate</h2>
            <p className={text}>
              Déjame el correo de la cuenta de Google que usas en Play Store. Te añado a la prueba y te aviso para que
              sigas los pasos de arriba.
            </p>
          </div>

          {sent ? (
            <div className="flex gap-3 items-start p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/40">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
              <p className="text-[13px] leading-relaxed text-emerald-900 dark:text-emerald-200">
                <strong>¡Enviado!</strong> Ya tengo tu correo. Cuando te haya añadido a la lista, sigue los pasos de{' '}
                <a href="#instalar" className="underline font-semibold">«Instálala así»</a>. Si tardo en responder, mira
                también en la carpeta de correo no deseado.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              <div className="space-y-1">
                <label htmlFor="tester-email" className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Correo de Google (Gmail)
                </label>
                <input
                  id="tester-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tunombre@gmail.com"
                  className="w-full px-4 py-3 rounded-2xl bg-[#F5F5F7] dark:bg-black border border-black/10 dark:border-white/10 text-sm text-[#1D1D1F] dark:text-[#F5F5F7] outline-none focus:ring-2 focus:ring-[#3A5245]/40"
                />
                {showGmailHint && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Asegúrate de que es el correo de tu cuenta de Google en el móvil; si no, Google Play no te dejará
                    unirte.
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label htmlFor="tester-name" className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Tu nombre <span className="font-medium opacity-60">(opcional)</span>
                </label>
                <input
                  id="tester-name"
                  type="text"
                  autoComplete="name"
                  maxLength={TESTER_NAME_MAX_LENGTH}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Para saber quién eres"
                  className="w-full px-4 py-3 rounded-2xl bg-[#F5F5F7] dark:bg-black border border-black/10 dark:border-white/10 text-sm text-[#1D1D1F] dark:text-[#F5F5F7] outline-none focus:ring-2 focus:ring-[#3A5245]/40"
                />
              </div>
              {/* Campo trampa: invisible para personas */}
              <div aria-hidden="true" className="absolute -left-[9999px] w-px h-px overflow-hidden">
                <label htmlFor="tester-website">Web</label>
                <input id="tester-website" type="text" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              <label className="flex gap-2.5 items-start text-[13px] text-[#1D1D1F]/85 dark:text-[#F5F5F7]/85">
                <input type="checkbox" checked={hasAndroid} onChange={(e) => setHasAndroid(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#3A5245]" />
                Tengo un móvil Android
              </label>
              <label className="flex gap-2.5 items-start text-[13px] text-[#1D1D1F]/85 dark:text-[#F5F5F7]/85">
                <input type="checkbox" checked={acceptedPrivacy} onChange={(e) => setAcceptedPrivacy(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#3A5245]" />
                <span>
                  Acepto que se use mi correo solo para invitarme a la prueba, según la{' '}
                  <a href={LEGAL_PATHS.privacidad} className="underline font-semibold text-[#3A5245] dark:text-[#C5A880]">
                    Política de Privacidad
                  </a>
                  .
                </span>
              </label>
              {error && (
                <p role="alert" className="text-[12px] font-semibold text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
              <button type="submit" disabled={isSending} className={`${primaryBtn} disabled:opacity-60`}>
                {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {isSending ? 'Enviando…' : 'Apuntarme como tester'}
              </button>
            </form>
          )}
        </section>

        {/* 4. iPhone */}
        <section id="iphone" className={`${card} space-y-4 scroll-mt-4`}>
          <div className="space-y-1">
            <h2 className={h2}>¿Tienes iPhone?</h2>
            <p className={text}>
              Todavía no hay app nativa para iPhone, pero no la necesitas: Mis Décimos funciona igual desde la web en{' '}
              <a href={APP_PUBLIC_ORIGIN} className="font-semibold underline text-[#3A5245] dark:text-[#C5A880]">
                {APP_PUBLIC_ORIGIN.replace('https://', '')}
              </a>
              . Entra, inicia sesión con tu correo y ya está. Si quieres, puedes instalarla en tu pantalla de inicio y se
              abrirá como una app más, a pantalla completa y con avisos de premios:
            </p>
          </div>
          <ol className="space-y-2">
            <li className="flex items-center gap-3 p-3 rounded-xl bg-sky-50/80 dark:bg-sky-900/20 border border-sky-200/80 dark:border-sky-800/40 text-sky-950 dark:text-sky-100 text-[13px]">
              <StepNumber n={1} />
              <span>Abre {APP_PUBLIC_ORIGIN.replace('https://', '')} en <strong>Safari</strong>.</span>
            </li>
            <li className="flex items-center gap-3 p-3 rounded-xl bg-sky-50/80 dark:bg-sky-900/20 border border-sky-200/80 dark:border-sky-800/40 text-sky-950 dark:text-sky-100 text-[13px]">
              <StepNumber n={2} />
              <span>
                Pulsa el botón <strong className="inline-flex items-center gap-0.5"><Share className="inline h-3.5 w-3.5" /> Compartir</strong>{' '}
                (abajo en el iPhone).
              </span>
            </li>
            <li className="flex items-center gap-3 p-3 rounded-xl bg-sky-50/80 dark:bg-sky-900/20 border border-sky-200/80 dark:border-sky-800/40 text-sky-950 dark:text-sky-100 text-[13px]">
              <StepNumber n={3} />
              <span>
                Baja en el menú y elige{' '}
                <strong className="inline-flex items-center gap-0.5"><PlusSquare className="inline h-3.5 w-3.5" /> «Añadir a pantalla de inicio»</strong>.
              </span>
            </li>
            <li className="flex items-center gap-3 p-3 rounded-xl bg-sky-50/80 dark:bg-sky-900/20 border border-sky-200/80 dark:border-sky-800/40 text-sky-950 dark:text-sky-100 text-[13px]">
              <StepNumber n={4} />
              <span>Pulsa <strong>«Añadir»</strong>. Verás el icono de Mis Décimos junto a tus apps.</span>
            </li>
          </ol>
          <p className="text-[11px] leading-relaxed text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
            En iPhone, los avisos de premios solo llegan si la abres desde ese icono de la pantalla de inicio. La prueba de
            Google Play es solo para Android, así que desde iPhone no hace falta apuntarse.
          </p>
        </section>

        {/* Preguntas frecuentes */}
        <section className={`${card} space-y-3`}>
          <h2 className={h2}>Preguntas rápidas</h2>
          <div className="space-y-2.5">
            <p className={text}><strong>¿Cuesta algo?</strong> No, es gratis.</p>
            <p className={text}>
              <strong>¿Qué pasa con mi correo?</strong> Solo se usa para añadirte a la prueba de Google Play. No se envía
              publicidad ni se comparte.
            </p>
            <p className={text}>
              <strong>¿Y después de los {TESTING_REQUIRED_DAYS} días?</strong> Puedes seguir usándola; cuando salga
              pública se actualizará sola.
            </p>
          </div>
          <p className="pt-2 text-[11px] text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
            <a href={LEGAL_PATHS.privacidad} className="underline">Política de Privacidad</a> ·{' '}
            <a href={LEGAL_PATHS.terminos} className="underline">Términos y Condiciones</a>
          </p>
        </section>
      </div>
    </div>
  )
}
