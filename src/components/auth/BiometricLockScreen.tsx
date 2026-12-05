import React, { useEffect, useRef, useState } from 'react'
import { Fingerprint, KeyRound, Loader2, Mail } from 'lucide-react'
import { EMAIL_RECOVERY_HINT, EMAIL_RECOVERY_LABEL } from '../../lib/securityLockOptions'
import {
  BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS,
  abortActiveWebAuthnRequest,
  describeWebAuthnError,
  isWebAuthnNotAllowedError,
  mapWebAuthnErrorMessage,
  verifyDeviceBiometric,
} from '../../lib/biometricLockHelper'
import {
  PIN_MAX_ATTEMPTS,
  attemptPinUnlock,
  clearAllBiometricSecurityState,
  getRemainingPinAttempts,
} from '../../lib/pinFallbackHelper'
import { PinCodeInput } from './PinCodeInput'

export type UnlockMethod = 'biometric' | 'pin'

export interface BiometricLockScreenProps {
  userId: string
  hasBiometric: boolean
  hasPin: boolean
  onUnlock: (method: UnlockMethod) => void
  onSignOut: () => Promise<void> | void
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  userId,
  hasBiometric,
  hasPin,
  onUnlock,
  onSignOut,
}) => {
  const [mode, setMode] = useState<'biometric' | 'pin'>(hasBiometric ? 'biometric' : 'pin')
  const [isVerifying, setIsVerifying] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [biometricFailed, setBiometricFailed] = useState(false)
  const [pin, setPin] = useState('')
  const [isCheckingPin, setIsCheckingPin] = useState(false)
  const [remainingAttempts, setRemainingAttempts] = useState(() =>
    hasPin ? getRemainingPinAttempts(userId) : PIN_MAX_ATTEMPTS
  )
  const hasAutoPromptedRef = useRef(false)
  const safetyTimerRef = useRef<number | null>(null)
  const attemptIdRef = useRef(0)

  const clearSafetyTimer = () => {
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
  }

  const signOutAndClear = async () => {
    abortActiveWebAuthnRequest()
    clearAllBiometricSecurityState(userId)
    setIsSigningOut(true)
    try {
      await onSignOut()
    } finally {
      setIsSigningOut(false)
    }
  }

  /**
   * Lanza la verificación en el mismo tick del gesto (sin awaits previos). El
   * botón nunca queda bloqueado: un nuevo toque cancela la petición pendiente
   * (por ejemplo, la automática que Android dejó colgada) y lanza otra.
   */
  const triggerVerify = (isAutoAttempt: boolean) => {
    const attemptId = ++attemptIdRef.current
    setIsVerifying(true)
    setErrorMsg(null)
    setErrorDetail(null)
    clearSafetyTimer()

    const verification = verifyDeviceBiometric()

    safetyTimerRef.current = window.setTimeout(() => {
      if (attemptIdRef.current !== attemptId) return
      abortActiveWebAuthnRequest()
      setIsVerifying(false)
      setBiometricFailed(true)
      if (!isAutoAttempt) {
        setErrorMsg('La huella no respondió. Reinténtalo o usa tu código de 4 dígitos.')
      }
    }, BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS)

    verification
      .then((ok) => {
        if (attemptIdRef.current !== attemptId) return
        if (ok) {
          onUnlock('biometric')
          return
        }
        setBiometricFailed(true)
        if (!isAutoAttempt) {
          setErrorMsg('No se pudo verificar tu identidad. Inténtalo de nuevo.')
        }
      })
      .catch((err: unknown) => {
        // Una petición sustituida por otra más reciente se ignora
        if (attemptIdRef.current !== attemptId) return
        setBiometricFailed(true)
        if (isAutoAttempt && isWebAuthnNotAllowedError(err)) {
          // Sin gesto previo Android puede rechazar el intento automático
          setErrorMsg(null)
        } else {
          setErrorMsg(mapWebAuthnErrorMessage(err))
          setErrorDetail(describeWebAuthnError(err))
        }
      })
      .finally(() => {
        if (attemptIdRef.current !== attemptId) return
        clearSafetyTimer()
        setIsVerifying(false)
      })
  }

  useEffect(() => {
    if (!hasBiometric || hasAutoPromptedRef.current) return
    hasAutoPromptedRef.current = true
    triggerVerify(true)
    return () => {
      clearSafetyTimer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBiometric])

  useEffect(() => {
    return () => {
      attemptIdRef.current += 1
      clearSafetyTimer()
      abortActiveWebAuthnRequest()
    }
  }, [])

  const switchToPin = () => {
    attemptIdRef.current += 1
    abortActiveWebAuthnRequest()
    clearSafetyTimer()
    setIsVerifying(false)
    setErrorMsg(null)
    setErrorDetail(null)
    setPin('')
    setMode('pin')
  }

  const submitPin = async (value: string) => {
    if (isCheckingPin || value.length !== 4) return
    setIsCheckingPin(true)
    setErrorMsg(null)
    try {
      const result = await attemptPinUnlock(userId, value)
      if (result.ok) {
        onUnlock('pin')
        return
      }
      setPin('')
      setRemainingAttempts(result.remainingAttempts)
      if (result.locked) {
        setErrorMsg('Demasiados intentos. Cerrando sesión por seguridad...')
        await signOutAndClear()
        return
      }
      setErrorMsg(
        `Código incorrecto. Te ${result.remainingAttempts === 1 ? 'queda' : 'quedan'} ${result.remainingAttempts} ${result.remainingAttempts === 1 ? 'intento' : 'intentos'}.`
      )
    } finally {
      setIsCheckingPin(false)
    }
  }

  const handlePinChange = (value: string) => {
    setPin(value)
    if (value.length === 4) void submitPin(value)
  }

  const pinIsPrimary = mode === 'pin' || (hasPin && biometricFailed)

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#000000] flex flex-col items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-lock-title"
    >
      <div className="w-full max-w-sm rounded-[26px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-xl p-7 flex flex-col items-center text-center space-y-5">
        <div className="h-16 w-16 rounded-2xl bg-[#3A5245]/10 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880] flex items-center justify-center shadow-xs">
          {mode === 'pin' ? <KeyRound className="h-8 w-8" /> : <Fingerprint className="h-8 w-8" />}
        </div>

        <div className="space-y-1.5">
          <h1
            id="biometric-lock-title"
            className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            Mis Décimos bloqueado
          </h1>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 leading-relaxed">
            {mode === 'pin'
              ? 'Introduce tu código de 4 dígitos para continuar'
              : 'Usa tu huella o desbloqueo del dispositivo para continuar'}
          </p>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="w-full rounded-xl bg-[#D04848]/10 border border-[#D04848]/25 px-3 py-2 text-[11px] font-medium text-[#D04848]"
          >
            {errorMsg}
          </p>
        )}
        {errorDetail && (
          <p className="-mt-2 text-[10px] text-[#1D1D1F]/45 dark:text-[#F5F5F7]/45 break-words text-center w-full">
            Detalle técnico: {errorDetail}
          </p>
        )}

        {mode === 'pin' ? (
          <div className="w-full space-y-3">
            <PinCodeInput
              value={pin}
              onChange={handlePinChange}
              disabled={isCheckingPin || isSigningOut}
              autoFocus
              ariaLabel="Código de 4 dígitos"
            />
            <p className="text-[11px] text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50">
              {isCheckingPin
                ? 'Comprobando...'
                : `${remainingAttempts} ${remainingAttempts === 1 ? 'intento disponible' : 'intentos disponibles'}`}
            </p>
            {hasBiometric && (
              <button
                type="button"
                onClick={() => {
                  setMode('biometric')
                  triggerVerify(false)
                }}
                disabled={isSigningOut}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl border border-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880] text-xs font-bold transition active:scale-98 disabled:opacity-50 cursor-pointer"
              >
                <Fingerprint className="h-4 w-4" />
                <span>Usar huella</span>
              </button>
            )}
          </div>
        ) : (
          <div className="w-full space-y-2.5">
            <button
              type="button"
              onClick={() => triggerVerify(false)}
              disabled={isSigningOut}
              className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs font-bold transition active:scale-98 disabled:opacity-50 shadow-sm cursor-pointer ${
                pinIsPrimary
                  ? 'border border-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880]'
                  : 'bg-[#3A5245] hover:bg-[#2F4439] text-white'
              }`}
            >
              {isVerifying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Fingerprint className="h-4 w-4" />
              )}
              <span>
                {isVerifying
                  ? 'Esperando huella... (pulsa para reintentar)'
                  : biometricFailed
                  ? 'Reintentar con huella'
                  : 'Desbloquear con huella'}
              </span>
            </button>

            {hasPin && (
              <button
                type="button"
                onClick={switchToPin}
                disabled={isSigningOut}
                className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl text-xs font-bold transition active:scale-98 disabled:opacity-50 cursor-pointer ${
                  pinIsPrimary
                    ? 'bg-[#3A5245] hover:bg-[#2F4439] text-white shadow-sm'
                    : 'text-[#3A5245] dark:text-[#C5A880] hover:underline'
                }`}
              >
                <KeyRound className="h-4 w-4" />
                <span>Introducir código de 4 dígitos</span>
              </button>
            )}
          </div>
        )}

        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => void signOutAndClear()}
            disabled={isSigningOut}
            className={`inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
              hasPin
                ? 'text-[11px] font-medium text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:text-[#3A5245] dark:hover:text-[#C5A880]'
                : 'text-xs font-bold text-[#3A5245] dark:text-[#C5A880] hover:underline'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            <span>{isSigningOut ? 'Cerrando sesión...' : EMAIL_RECOVERY_LABEL}</span>
          </button>
          {!hasPin && (
            <p className="text-[10px] leading-snug text-[#1D1D1F]/45 dark:text-[#F5F5F7]/45 max-w-[16rem]">
              {EMAIL_RECOVERY_HINT}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
