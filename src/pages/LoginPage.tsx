import React, { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { translateAuthError } from '../lib/authErrorMessages'
import { Mail, ArrowRight, Loader2, RefreshCw, AlertCircle, Download, Lock } from 'lucide-react'
import { usePwaInstall } from '../hooks/usePwaInstall'
import { detectPwaPlatform } from '../hooks/usePwaInstallPrompt'
import {
  disableLoginInstallOffer,
  isLoginInstallOfferDisabled,
  shouldOfferInstallAtLogin,
  shouldShowLoginInstallButton,
} from '../lib/pwaPromptDecision'
import { checkGetInstalledRelatedApps } from '../hooks/usePwaInstallPrompt'
import { InstallAppOfferModal } from '../components/pwa/InstallAppOfferModal'
import { PwaInstallBanner } from '../components/pwa/PwaInstallBanner'
import { TermsAndConditionsModal } from '../components/common/TermsAndConditionsModal'
import {
  CURRENT_TERMS_VERSION,
  TERMS_ACCEPTED_STORAGE_KEY,
  getLocalAcceptedTermsVersion,
  saveLocalAcceptedTermsVersion,
} from '../lib/termsAndConditions'
import {
  buildOAuthRedirectTo,
  parseOAuthReturnError,
  shouldShowGoogleSignIn,
  stripOAuthErrorParams,
} from '../lib/oauthHelper'
import { LEGAL_PATHS } from '../lib/legalPages'
import { LOGIN_ERROR_STORAGE_KEY } from '../lib/emailLinkAuth'
import { shouldShowPasswordLogin, validatePasswordLogin } from '../lib/passwordLogin'

/** Logotipo oficial multicolor de Google («G»). */
const GoogleLogo: React.FC = () => (
  <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
)

export const LoginPage: React.FC = () => {
  const [step, setStep] = useState<'email' | 'otp' | 'password'>('email')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState(['', '', '', '', '', ''])
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [countdown, setCountdown] = useState(0)
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(
    () => getLocalAcceptedTermsVersion() === CURRENT_TERMS_VERSION
  )
  const [isTermsModalOpen, setIsTermsModalOpen] = useState(false)
  const [isGoogleLoading, setIsGoogleLoading] = useState(false)
  // «Código por correo» despliega el formulario del correo
  const [isEmailFormOpen, setIsEmailFormOpen] = useState(false)
  // Modal de instalación al pulsar «Verificar y entrar»
  const [isInstallOfferOpen, setIsInstallOfferOpen] = useState(false)
  const [isInstallOfferWorking, setIsInstallOfferWorking] = useState(false)
  const [isInstalledDetected, setIsInstalledDetected] = useState(false)
  const verifyAfterInstructionsRef = useRef(false)

  const otpInputsRef = useRef<(HTMLInputElement | null)[]>([])
  const {
    isStandalone,
    hasNativePrompt,
    installApp,
    isInstructionModalOpen,
    closeInstructionsModal,
  } = usePwaInstall()

  // Botón de Google oculto en la app instalada en iPhone/iPad (la sesión se quedaría en Safari)
  const showGoogleSignIn =
    typeof navigator !== 'undefined' &&
    shouldShowGoogleSignIn({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      isStandalone,
    })

  // Si no hay botón de Google (app instalada en iPhone/iPad), el formulario de correo se muestra abierto
  const emailFormOpen = isEmailFormOpen || !showGoogleSignIn

  // Acceso con contraseña solo en la app de Android (revisión de Google Play) o con ?acceso=revisor
  const showPasswordLogin =
    typeof window !== 'undefined' &&
    shouldShowPasswordLogin({
      userAgent: navigator.userAgent,
      isStandalone,
      referrer: document.referrer,
      search: window.location.search,
    })

  // Enlace del correo ya usado o caducado (lo valida AuthContext): se avisa una vez
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(LOGIN_ERROR_STORAGE_KEY)
      if (stored) {
        sessionStorage.removeItem(LOGIN_ERROR_STORAGE_KEY)
        setErrorMsg(stored)
      }
    } catch {
      /* sin sessionStorage */
    }
  }, [])

  // Vuelta de Google con error (cancelado o fallo): mensaje en español y URL limpia
  useEffect(() => {
    if (typeof window === 'undefined') return
    const message = parseOAuthReturnError(window.location)
    if (!message) return
    setErrorMsg(message)
    window.history.replaceState(window.history.state, '', stripOAuthErrorParams(window.location))
  }, [])

  // Manejador: Continuar con Google (vuelve a la misma ruta, p. ej. un enlace de invitación)
  const handleGoogleSignIn = async () => {
    setErrorMsg(null)
    setSuccessMsg(null)
    if (!acceptedTerms) {
      setErrorMsg('Debes leer y aceptar los Términos y Condiciones de uso para continuar.')
      return
    }
    try {
      setIsGoogleLoading(true)
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: buildOAuthRedirectTo(window.location),
          queryParams: { prompt: 'select_account' },
        },
      })
      if (error) throw error
      // El navegador sale hacia Google; se mantiene el estado de carga hasta entonces
    } catch (err: unknown) {
      console.error('Error al iniciar sesión con Google:', err)
      setErrorMsg('No se ha podido abrir el acceso con Google. Inténtalo de nuevo o entra con el código por correo.')
      setIsGoogleLoading(false)
    }
  }

  // Manejador: acceso con correo y contraseña (solo cuentas creadas por el administrador,
  // p. ej. la de los revisores de Google Play; la app no permite crear contraseñas)
  const handlePasswordSignIn = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)
    const result = validatePasswordLogin({ email, password, acceptedTerms })
    if (!result.ok) {
      setErrorMsg(result.error)
      return
    }
    try {
      setIsLoading(true)
      const { error } = await supabase.auth.signInWithPassword({
        email: result.email,
        password: result.password,
      })
      if (error) throw error
      setPassword('')
    } catch (err: unknown) {
      console.error('Error al iniciar sesión con contraseña:', err)
      setErrorMsg(translateAuthError(err, 'No se ha podido iniciar sesión. Inténtalo de nuevo.'))
    } finally {
      setIsLoading(false)
    }
  }

  // Temporizador de reenvío de 60 segundos
  useEffect(() => {
    let timer: NodeJS.Timeout
    if (countdown > 0) {
      timer = setTimeout(() => setCountdown(countdown - 1), 1000)
    }
    return () => clearTimeout(timer)
  }, [countdown])

  // Manejador: Enviar código OTP por correo
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setErrorMsg(null)
    setSuccessMsg(null)

    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
      setErrorMsg('Por favor, introduce un correo electrónico válido.')
      return
    }

    if (!acceptedTerms) {
      setErrorMsg('Debes leer y aceptar los Términos y Condiciones de uso para continuar.')
      return
    }

    try {
      setIsLoading(true)
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      })

      if (error) {
        throw error
      }

      setStep('otp')
      setCountdown(60)
      setSuccessMsg(`Introduce el código de 6 dígitos enviado a ${cleanEmail}`)
      // Auto-focus en el primer input de código
      setTimeout(() => {
        otpInputsRef.current[0]?.focus()
      }, 100)
    } catch (err: unknown) {
      console.error('Error al solicitar OTP:', err)
      setErrorMsg(translateAuthError(err, 'No se ha podido enviar el código. Inténtalo de nuevo en unos segundos.'))
    } finally {
      setIsLoading(false)
    }
  }

  // ¿La app ya está instalada en este dispositivo? (Chrome Android: getInstalledRelatedApps)
  useEffect(() => {
    let cancelled = false
    void checkGetInstalledRelatedApps().then((installed) => {
      if (!cancelled) setIsInstalledDetected(installed)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // Manejador: pulsar «Verificar y entrar». Si la app no está instalada, primero se ofrece
  // instalarla (modal); «Ahora no» o la instalación continúan con la verificación del código.
  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setErrorMsg(null)
    if (otp.join('').trim().length !== 6) {
      setErrorMsg('Debes introducir el código completo de 6 dígitos.')
      return
    }
    if (
      shouldOfferInstallAtLogin({
        isStandalone,
        isInstalledDetected,
        isNeverShowChecked: isLoginInstallOfferDisabled(),
      })
    ) {
      setIsInstallOfferOpen(true)
      return
    }
    await verifyOtpCode()
  }

  const handleInstallOfferCancel = (neverShowAgain: boolean) => {
    if (neverShowAgain) disableLoginInstallOffer()
    setIsInstallOfferOpen(false)
    void verifyOtpCode()
  }

  const handleInstallOfferInstall = async (neverShowAgain: boolean) => {
    if (neverShowAgain) disableLoginInstallOffer()
    setIsInstallOfferWorking(true)
    const hadNativePrompt = hasNativePrompt
    try {
      await installApp()
    } finally {
      setIsInstallOfferWorking(false)
      setIsInstallOfferOpen(false)
    }
    if (hadNativePrompt) {
      // Android/Chrome: la sesión del navegador la comparte la app instalada
      void verifyOtpCode()
    } else {
      // iOS u otros: se muestran las instrucciones y se entra al cerrarlas
      verifyAfterInstructionsRef.current = true
    }
  }

  // Al cerrar las instrucciones de instalación abiertas desde el modal, continuar con el acceso
  useEffect(() => {
    if (!isInstructionModalOpen && verifyAfterInstructionsRef.current) {
      verifyAfterInstructionsRef.current = false
      void verifyOtpCode()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInstructionModalOpen])

  // Verificación del código OTP
  const verifyOtpCode = async () => {
    setErrorMsg(null)
    const code = otp.join('').trim()
    if (code.length !== 6) {
      setErrorMsg('Debes introducir el código completo de 6 dígitos.')
      return
    }

    try {
      setIsLoading(true)
      const cleanEmail = email.trim().toLowerCase()
      const { error: emailError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'email',
      })

      if (emailError) {
        // Si type: 'email' devuelve error (habitual en usuario recién creado sin confirmar),
        // reintentamos automáticamente con type: 'signup'
        console.warn('verifyOtp con type: email falló, reintentando con type: signup...', emailError.message)
        const { error: signupError } = await supabase.auth.verifyOtp({
          email: cleanEmail,
          token: code,
          type: 'signup',
        })

        if (signupError) {
          throw signupError
        }
      }

      // La sesión se actualiza automáticamente y AuthContext detectará el cambio
    } catch (err: unknown) {
      console.error('Error al verificar OTP:', err)
      setErrorMsg(translateAuthError(err, 'Código incorrecto o expirado. Inténtalo de nuevo.'))
    } finally {
      setIsLoading(false)
    }
  }

  // Soporte para edición y pegado en los 6 campos
  const handleOtpChange = (index: number, value: string) => {
    const cleanVal = value.replace(/\D/g, '')

    // Caso pegado de código completo (ej: "123456")
    if (cleanVal.length > 1) {
      const pasted = cleanVal.slice(0, 6).split('')
      const nextOtp = [...otp]
      pasted.forEach((char, i) => {
        nextOtp[i] = char
      })
      setOtp(nextOtp)
      const nextFocus = Math.min(pasted.length, 5)
      otpInputsRef.current[nextFocus]?.focus()
      return
    }

    const nextOtp = [...otp]
    nextOtp[index] = cleanVal ? cleanVal[0] : ''
    setOtp(nextOtp)

    if (cleanVal && index < 5) {
      otpInputsRef.current[index + 1]?.focus()
    }
  }

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      otpInputsRef.current[index - 1]?.focus()
    }
  }


  // Casilla de Términos, común al acceso con código y al acceso con contraseña
  const termsCheckbox = (
    <label className="flex items-start gap-2.5 min-h-[44px] py-1 text-left text-xs text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={acceptedTerms}
        onChange={(e) => {
          const checked = e.target.checked
          setAcceptedTerms(checked)
          if (checked) {
            setErrorMsg(null)
            saveLocalAcceptedTermsVersion(CURRENT_TERMS_VERSION)
          } else if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(TERMS_ACCEPTED_STORAGE_KEY)
          }
        }}
        className="mt-0.5 h-4 w-4 rounded border-black/20 accent-[#3A5245] shrink-0 cursor-pointer"
      />
      <span className="leading-relaxed">
        He leído y acepto los{' '}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setIsTermsModalOpen(true)
          }}
          className="underline font-semibold text-[#3A5245] dark:text-[#C5A880] hover:opacity-80 cursor-pointer"
        >
          Términos y Condiciones de uso
        </button>
        .
      </span>
    </label>
  )

  const inputClass =
    'w-full pl-10 pr-4 py-3 rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#1D1D1F] text-sm text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[#1D1D1F]/40 dark:placeholder-[#F5F5F7]/40 focus:outline-none focus:ring-2 focus:ring-[#C5A880]/60 focus:border-[#C5A880] transition'
  const goldButtonClass =
    'w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-sm font-semibold shadow-sm active:scale-98 transition disabled:opacity-45 disabled:pointer-events-none cursor-pointer'
  const methodButtonClass =
    'w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-2xl border border-black/10 dark:border-white/15 bg-white dark:bg-[#1D1D1F] hover:bg-white/70 dark:hover:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] text-sm font-semibold shadow-sm active:scale-98 transition disabled:opacity-60 disabled:pointer-events-none cursor-pointer'

  return (
    <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#000000] flex flex-col items-center justify-center px-6 py-10 transition-colors">
      {/* Sin contenedor: la pantalla de entrada se integra con el fondo */}
      <div className="w-full max-w-sm space-y-7">
        {/* Cabecera / Identidad */}
        <div className="text-center space-y-2">
          <img
            src="/logo-4mills.png"
            alt="Mis Décimos"
            className="w-24 h-24 rounded-[26px] object-contain shadow-md mb-3 mx-auto"
            width={96}
            height={96}
          />
          <h1 className="text-3xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">
            Mis Décimos
          </h1>
          <p className="text-sm font-medium text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
            Gestiona y comparte tus décimos de Lotería
          </p>
        </div>

        {/* Notificaciones de error o éxito */}
        {errorMsg && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#D04848]/10 border border-[#D04848]/30 text-[#D04848] text-xs">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#D04848]" />
            <p className="leading-snug">{errorMsg}</p>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-[#3A5245] text-white text-xs text-center font-medium">
            {successMsg}
          </div>
        )}

        {step === 'email' ? (
          /* Métodos de acceso: Google primero y «Código por correo» desplegable */
          <div className="space-y-3">
            {showGoogleSignIn && (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={isGoogleLoading || isLoading}
                className={methodButtonClass}
              >
                {isGoogleLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Redirigiendo a Google...</span>
                  </>
                ) : (
                  <>
                    <GoogleLogo />
                    <span>Continuar con Google</span>
                  </>
                )}
              </button>
            )}

            {!emailFormOpen ? (
              <button
                type="button"
                onClick={() => {
                  setIsEmailFormOpen(true)
                  setErrorMsg(null)
                }}
                className={methodButtonClass}
              >
                <Mail className="h-[18px] w-[18px] text-[#3A5245] dark:text-[#C5A880]" />
                <span>Código por correo</span>
              </button>
            ) : (
              <form
                onSubmit={handleSendOtp}
                className="space-y-3 pt-1 animate-in fade-in slide-in-from-top-1 duration-200"
              >
                <div className="space-y-1.5 text-left">
                  <label
                    htmlFor="email"
                    className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
                  >
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40">
                      <Mail className="h-4 w-4" />
                    </div>
                    <input
                      id="email"
                      type="email"
                      required
                      autoFocus
                      placeholder="tu@email.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 pt-0.5">
                    Te enviaremos un código temporal de 6 dígitos
                  </p>
                </div>

                <button type="submit" disabled={isLoading || !email.trim()} className={goldButtonClass}>
                  {isLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Enviando código...</span>
                    </>
                  ) : (
                    <>
                      <span>Enviar código</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            {showPasswordLogin && (
              <button
                type="button"
                onClick={() => {
                  setStep('password')
                  setErrorMsg(null)
                  setSuccessMsg(null)
                }}
                className="w-full pt-1 text-[11px] font-medium text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55 hover:text-[#3A5245] dark:hover:text-[#C5A880] underline transition cursor-pointer"
              >
                Entrar con contraseña
              </button>
            )}
          </div>
        ) : step === 'password' ? (
          /* Acceso con contraseña (cuentas creadas por el administrador) */
          <form onSubmit={handlePasswordSignIn} className="space-y-4">
            <div className="space-y-1.5 text-left">
              <label
                htmlFor="password-email"
                className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40">
                  <Mail className="h-4 w-4" />
                </div>
                <input
                  id="password-email"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="tu@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-1.5 text-left">
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40">
                  <Lock className="h-4 w-4" />
                </div>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={inputClass}
                />
              </div>
              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 pt-0.5">
                Solo para cuentas con contraseña asignada. Si no tienes una, entra con el código por correo.
              </p>
            </div>

            <button
              type="submit"
              disabled={isLoading || !email.trim() || !password}
              className={goldButtonClass}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Entrando...</span>
                </>
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setStep('email')
                setPassword('')
                setErrorMsg(null)
              }}
              className="w-full text-xs font-medium text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#C5A880] transition cursor-pointer"
            >
              Volver
            </button>
          </form>
        ) : (
          /* Paso 2: Código OTP de 6 dígitos */
          <form onSubmit={handleVerifyOtp} className="space-y-5">
            {/* Inputs de 6 dígitos */}
            <div className="flex justify-center gap-2 sm:gap-2.5">
              {otp.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => (otpInputsRef.current[idx] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleOtpChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  className="w-11 h-13 sm:w-12 sm:h-14 text-center text-xl font-bold tabular-nums rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] focus:outline-none focus:ring-2 focus:ring-[#C5A880]/40 focus:border-[#C5A880] transition shadow-sm"
                />
              ))}
            </div>

            <button
              type="submit"
              disabled={isLoading || otp.join('').length !== 6}
              className={goldButtonClass}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Verificando...</span>
                </>
              ) : (
                <span>Verificar y entrar</span>
              )}
            </button>

            {/* Acciones secundarias: reenviar y cambiar email */}
            <div className="flex items-center justify-between text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 pt-2 border-t border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10">
              <button
                type="button"
                onClick={() => {
                  setStep('email')
                  setSuccessMsg(null)
                }}
                className="hover:text-[#C5A880] font-medium transition cursor-pointer"
              >
                Cambiar correo
              </button>

              <button
                type="button"
                onClick={() => handleSendOtp()}
                disabled={countdown > 0 || isLoading}
                className="flex items-center gap-1 font-medium text-[#1D1D1F] dark:text-[#F5F5F7] hover:text-[#C5A880] transition disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
                {countdown > 0 ? `Reenviar (${countdown}s)` : 'Reenviar código'}
              </button>
            </div>
          </form>
        )}

        {/* Términos: aparte, comunes a todos los métodos de acceso */}
        {step !== 'otp' && (
          <div className="pt-1 border-t border-[#1D1D1F]/[0.08] dark:border-[#F5F5F7]/[0.1]">
            {termsCheckbox}
          </div>
        )}
      </div>

      {shouldShowLoginInstallButton(isStandalone) && (
        <button
          type="button"
          onClick={() => {
            void installApp()
          }}
          className="mt-5 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#C5A880]/45 bg-white dark:bg-[#1D1D1F] hover:bg-[#C5A880]/15 text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-semibold shadow-xs active:scale-98 transition cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-[#3A5245] dark:text-[#C5A880]" />
          <span>Instalar aplicación</span>
        </button>
      )}

      <p className="mt-4 text-[11px] text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 text-center">
        <a href={LEGAL_PATHS.privacidad} className="underline hover:text-[#3A5245] dark:hover:text-[#C5A880]">
          Privacidad
        </a>
        {' · '}
        <a href={LEGAL_PATHS.terminos} className="underline hover:text-[#3A5245] dark:hover:text-[#C5A880]">
          Términos
        </a>
      </p>

      <PwaInstallBanner
        isOpen={isInstructionModalOpen}
        platform={detectPwaPlatform()}
        hasNativePrompt={hasNativePrompt}
        onInstall={installApp}
        onDismiss={closeInstructionsModal}
        onNeverShowAgain={closeInstructionsModal}
      />

      <InstallAppOfferModal
        isOpen={isInstallOfferOpen}
        isWorking={isInstallOfferWorking}
        onInstall={(neverShowAgain) => void handleInstallOfferInstall(neverShowAgain)}
        onCancel={handleInstallOfferCancel}
      />

      <TermsAndConditionsModal
        isOpen={isTermsModalOpen}
        onClose={() => setIsTermsModalOpen(false)}
        onAccept={() => {
          setAcceptedTerms(true)
          setErrorMsg(null)
        }}
      />
    </div>
  )
}
