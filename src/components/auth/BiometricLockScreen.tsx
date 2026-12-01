import React, { useEffect, useRef, useState } from 'react'
import { Fingerprint, Loader2, LogOut } from 'lucide-react'
import {
  BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS,
  abortActiveWebAuthnRequest,
  isWebAuthnNotAllowedError,
  mapWebAuthnErrorMessage,
  verifyDeviceBiometric,
} from '../../lib/biometricLockHelper'

export interface BiometricLockScreenProps {
  credentialId: string
  onUnlock: () => void
  onSignOut: () => Promise<void> | void
}

export const BiometricLockScreen: React.FC<BiometricLockScreenProps> = ({
  credentialId,
  onUnlock,
  onSignOut,
}) => {
  const [isVerifying, setIsVerifying] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const hasAutoPromptedRef = useRef(false)
  const safetyTimerRef = useRef<number | null>(null)

  const clearSafetyTimer = () => {
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
  }

  const triggerVerify = async (isAutoAttempt: boolean) => {
    if (isVerifying) return
    setIsVerifying(true)
    setErrorMsg(null)
    clearSafetyTimer()

    // Timeout de seguridad para evitar que el botón quede bloqueado en "Verificando..."
    safetyTimerRef.current = window.setTimeout(() => {
      abortActiveWebAuthnRequest()
      setIsVerifying(false)
    }, BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS)

    try {
      const ok = await verifyDeviceBiometric(credentialId)
      if (ok) {
        onUnlock()
      } else if (!isAutoAttempt) {
        setErrorMsg('No se pudo verificar tu identidad. Inténtalo de nuevo.')
      }
    } catch (err) {
      if (isAutoAttempt && isWebAuthnNotAllowedError(err)) {
        // En Android PWA sin gesto previo, dejar el botón listo sin error alarmante
        setErrorMsg(null)
      } else {
        setErrorMsg(mapWebAuthnErrorMessage(err))
      }
    } finally {
      clearSafetyTimer()
      setIsVerifying(false)
    }
  }

  useEffect(() => {
    if (hasAutoPromptedRef.current) return
    hasAutoPromptedRef.current = true
    void triggerVerify(true)
    return () => {
      clearSafetyTimer()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credentialId])

  const handleSignOutClick = async () => {
    if (isSigningOut) return
    abortActiveWebAuthnRequest()
    setIsSigningOut(true)
    try {
      await onSignOut()
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#000000] flex flex-col items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="biometric-lock-title"
    >
      <div className="w-full max-w-sm rounded-[26px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-xl p-7 flex flex-col items-center text-center space-y-5">
        <div className="h-16 w-16 rounded-2xl bg-[#3A5245]/10 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880] flex items-center justify-center shadow-xs">
          <Fingerprint className="h-8 w-8" />
        </div>

        <div className="space-y-1.5">
          <h1
            id="biometric-lock-title"
            className="text-lg font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            Mis Décimos bloqueado
          </h1>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 leading-relaxed">
            Usa tu huella o desbloqueo del dispositivo para continuar
          </p>
        </div>

        {errorMsg && (
          <p className="w-full rounded-xl bg-[#D04848]/10 border border-[#D04848]/25 px-3 py-2 text-[11px] font-medium text-[#D04848]">
            {errorMsg}
          </p>
        )}

        <button
          type="button"
          onClick={() => void triggerVerify(false)}
          disabled={isVerifying || isSigningOut}
          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#3A5245] hover:bg-[#2F4439] text-white text-xs font-bold transition active:scale-98 disabled:opacity-50 shadow-sm cursor-pointer"
        >
          {isVerifying ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Fingerprint className="h-4 w-4" />
          )}
          <span>{isVerifying ? 'Verificando...' : 'Desbloquear con huella'}</span>
        </button>

        <button
          type="button"
          onClick={handleSignOutClick}
          disabled={isSigningOut}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:text-[#D04848] dark:hover:text-[#D04848] transition cursor-pointer disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>{isSigningOut ? 'Cerrando sesión...' : 'Cerrar sesión'}</span>
        </button>
      </div>
    </div>
  )
}
