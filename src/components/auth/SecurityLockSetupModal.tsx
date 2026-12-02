import React, { useEffect, useRef, useState } from 'react'
import { Fingerprint, KeyRound, Loader2, X } from 'lucide-react'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import {
  BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
  BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS,
  abortActiveWebAuthnRequest,
  createDeviceBiometricCredential,
  describeWebAuthnError,
  isWebAuthnNotAllowedError,
  mapWebAuthnErrorMessage,
  verifyDeviceBiometric,
  writeBiometricLockConfig,
  type BiometricLockConfig,
} from '../../lib/biometricLockHelper'
import {
  attemptPinUnlock,
  buildPinRecord,
  clearAllBiometricSecurityState,
  writePinRecord,
  type StoredPinRecord,
} from '../../lib/pinFallbackHelper'
import { PinCodeInput } from './PinCodeInput'

export type SecurityLockSetupMode = 'enable' | 'changePin' | 'disable'

export interface SecurityLockSetupModalProps {
  isOpen: boolean
  mode: SecurityLockSetupMode
  userId: string
  userLabel: string
  /** El navegador expone WebAuthn (se puede intentar registrar la huella). */
  canUseBiometric: boolean
  hasBiometric: boolean
  hasPin: boolean
  onClose: () => void
  onDone: (message: string) => void
  onForcedSignOut: () => Promise<void> | void
}

type Step = 'verify' | 'newPin' | 'confirmPin' | 'biometric'

const PRIMARY_BTN =
  'w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#3A5245] hover:bg-[#2F4439] text-white text-xs font-bold transition active:scale-98 disabled:opacity-50 shadow-sm cursor-pointer'
const SECONDARY_BTN =
  'w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl border border-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880] text-xs font-bold transition active:scale-98 disabled:opacity-50 cursor-pointer'

export const SecurityLockSetupModal: React.FC<SecurityLockSetupModalProps> = ({
  isOpen,
  mode,
  userId,
  userLabel,
  canUseBiometric,
  hasBiometric,
  hasPin,
  onClose,
  onDone,
  onForcedSignOut,
}) => {
  // Desactivar siempre pasa por «verify»; cambiar el código solo si hay algo con qué verificar
  const initialStep: Step =
    mode === 'disable' || (mode === 'changePin' && (hasBiometric || hasPin)) ? 'verify' : 'newPin'

  const [step, setStep] = useState<Step>(initialStep)
  const [pin, setPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [pendingRecord, setPendingRecord] = useState<StoredPinRecord | null>(null)
  const [isBusy, setIsBusy] = useState(false)
  const [isCheckingPin, setIsCheckingPin] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [biometricFailed, setBiometricFailed] = useState(false)
  const safetyTimerRef = useRef<number | null>(null)
  const attemptIdRef = useRef(0)

  const clearSafetyTimer = () => {
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
  }

  const handleClose = () => {
    attemptIdRef.current += 1
    clearSafetyTimer()
    abortActiveWebAuthnRequest()
    onClose()
  }

  useModalBackHandler({ isOpen, onClose: handleClose, modalKey: 'security_lock_setup_modal' })

  // Reiniciar el asistente cada vez que se abre
  useEffect(() => {
    if (!isOpen) return
    setStep(initialStep)
    setPin('')
    setNewPin('')
    setPendingRecord(null)
    setIsBusy(false)
    setIsCheckingPin(false)
    setErrorMsg(null)
    setErrorDetail(null)
    setBiometricFailed(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, mode])

  useEffect(() => {
    return () => {
      clearSafetyTimer()
    }
  }, [])

  if (!isOpen) return null

  /** Tras verificar identidad (huella o PIN actual). */
  const afterVerified = () => {
    if (mode === 'disable') {
      clearAllBiometricSecurityState(userId)
      onDone('Bloqueo desactivado en este dispositivo.')
      return
    }
    setErrorMsg(null)
    setPin('')
    setStep('newPin')
  }

  /**
   * Ejecuta una operación WebAuthn lanzada en el mismo tick del toque, con un
   * tiempo máximo para que la UI nunca se quede bloqueada.
   */
  const runWebAuthn = <T,>(
    start: () => Promise<T>,
    onSuccess: (value: T) => void,
    mapError: (err: unknown) => string = mapWebAuthnErrorMessage
  ) => {
    const attemptId = ++attemptIdRef.current
    setIsBusy(true)
    setErrorMsg(null)
    setErrorDetail(null)
    clearSafetyTimer()

    const operation = start()

    safetyTimerRef.current = window.setTimeout(() => {
      if (attemptIdRef.current !== attemptId) return
      abortActiveWebAuthnRequest()
      setIsBusy(false)
      setBiometricFailed(true)
      setErrorMsg('La huella no respondió. Reinténtalo o continúa con el código.')
      setErrorDetail('Sin respuesta del gestor de llaves')
    }, BIOMETRIC_VERIFY_SAFETY_TIMEOUT_MS)

    operation
      .then((value) => {
        if (attemptIdRef.current !== attemptId) return
        onSuccess(value)
      })
      .catch((err: unknown) => {
        if (attemptIdRef.current !== attemptId) return
        setBiometricFailed(true)
        setErrorMsg(mapError(err))
        setErrorDetail(describeWebAuthnError(err))
      })
      .finally(() => {
        if (attemptIdRef.current !== attemptId) return
        clearSafetyTimer()
        setIsBusy(false)
      })
  }

  const handleVerifyBiometric = () => {
    runWebAuthn(verifyDeviceBiometric, (ok) => {
      if (ok) afterVerified()
      else {
        setBiometricFailed(true)
        setErrorMsg('No se pudo verificar tu huella.')
      }
    })
  }

  const handleVerifyPin = async (value: string) => {
    if (isCheckingPin || value.length !== 4) return
    setIsCheckingPin(true)
    setErrorMsg(null)
    try {
      const result = await attemptPinUnlock(userId, value)
      if (result.ok) {
        afterVerified()
        return
      }
      setPin('')
      if (result.locked) {
        clearAllBiometricSecurityState(userId)
        setErrorMsg('Demasiados intentos. Cerrando sesión por seguridad...')
        await onForcedSignOut()
        return
      }
      setErrorMsg(
        `Código incorrecto. Te ${result.remainingAttempts === 1 ? 'queda' : 'quedan'} ${result.remainingAttempts} ${result.remainingAttempts === 1 ? 'intento' : 'intentos'}.`
      )
    } finally {
      setIsCheckingPin(false)
    }
  }

  const handleNewPin = (value: string) => {
    setPin(value)
    if (value.length === 4) {
      setNewPin(value)
      setPin('')
      setErrorMsg(null)
      setStep('confirmPin')
    }
  }

  const finalizePinOnly = (record: StoredPinRecord) => {
    writePinRecord(userId, record)
    const config: BiometricLockConfig = {
      enabled: true,
      credentialId: '',
      timeoutMs: BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
      updatedAt: new Date().toISOString(),
    }
    writeBiometricLockConfig(userId, config)
    onDone('Bloqueo con código de 4 dígitos activado en este dispositivo.')
  }

  const handleConfirmPin = async (value: string) => {
    setPin(value)
    if (value.length !== 4 || isBusy) return
    if (value !== newPin) {
      setPin('')
      setNewPin('')
      setErrorMsg('Los códigos no coinciden. Vuelve a elegir tu código.')
      setStep('newPin')
      return
    }
    setIsBusy(true)
    try {
      const record = await buildPinRecord(value)
      if (mode === 'changePin') {
        writePinRecord(userId, record)
        onDone('Código de 4 dígitos actualizado.')
        return
      }
      // Activación: el PIN no se guarda hasta terminar (sin estados a medias)
      setPendingRecord(record)
      setPin('')
      if (canUseBiometric) {
        setErrorMsg(null)
        setStep('biometric')
      } else {
        finalizePinOnly(record)
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar el código.')
    } finally {
      setIsBusy(false)
    }
  }

  const handleRegisterBiometric = () => {
    if (!pendingRecord) return
    const record = pendingRecord
    runWebAuthn(
      () => createDeviceBiometricCredential(userId, userLabel),
      (config) => {
        writePinRecord(userId, record)
        writeBiometricLockConfig(userId, config)
        onDone('Bloqueo con huella y código de 4 dígitos activado en este dispositivo.')
      },
      (err) =>
        isWebAuthnNotAllowedError(err)
          ? 'No se pudo registrar la huella (cancelado o no permitido). Reinténtalo o usa solo el código.'
          : mapWebAuthnErrorMessage(err)
    )
  }

  const title =
    mode === 'enable'
      ? 'Activar bloqueo al abrir'
      : mode === 'disable'
      ? 'Desactivar bloqueo'
      : hasPin
      ? 'Cambiar código de 4 dígitos'
      : 'Configurar código de 4 dígitos'

  let description = ''
  if (step === 'verify') {
    description =
      hasBiometric && hasPin
        ? 'Confirma que eres tú con tu huella o tu código actual.'
        : hasPin
        ? 'Introduce tu código actual.'
        : hasBiometric
        ? 'Confirma que eres tú con tu huella.'
        : 'Confirma para continuar.'
  } else if (step === 'newPin') {
    description =
      mode === 'enable'
        ? 'Elige un código de 4 dígitos. Servirá para entrar si la huella falla.'
        : 'Elige tu nuevo código de 4 dígitos.'
  } else if (step === 'confirmPin') {
    description = 'Repite el código para confirmarlo.'
  } else {
    description = 'Ahora registra tu huella. Si no funciona en este dispositivo, puedes usar solo el código.'
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="security-lock-setup-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-sm bg-white dark:bg-[#1D1D1F] rounded-[22px] p-5 shadow-2xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 flex flex-col gap-4 animate-in zoom-in-95 duration-200 relative">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar"
          className="absolute top-3.5 right-3.5 p-1.5 rounded-full text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center gap-2 pt-1">
          <div className="h-12 w-12 rounded-2xl bg-[#3A5245]/10 dark:bg-[#3A5245]/30 text-[#3A5245] dark:text-[#C5A880] flex items-center justify-center">
            {step === 'biometric' ? <Fingerprint className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
          </div>
          <h2
            id="security-lock-setup-title"
            className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]"
          >
            {title}
          </h2>
          <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 leading-relaxed">
            {description}
          </p>
        </div>

        {errorMsg && (
          <p
            role="alert"
            className="rounded-xl bg-[#D04848]/10 border border-[#D04848]/25 px-3 py-2 text-[11px] font-medium text-[#D04848] text-center"
          >
            {errorMsg}
          </p>
        )}
        {errorDetail && (
          <p className="-mt-2 text-[10px] text-[#1D1D1F]/45 dark:text-[#F5F5F7]/45 break-words text-center">
            Detalle técnico: {errorDetail}
          </p>
        )}

        {step === 'verify' && (
          <div className="space-y-3">
            {hasPin && (
              <PinCodeInput
                value={pin}
                onChange={(v) => {
                  setPin(v)
                  if (v.length === 4) void handleVerifyPin(v)
                }}
                disabled={isCheckingPin}
                autoFocus={!hasBiometric}
                ariaLabel="Código actual de 4 dígitos"
              />
            )}
            {hasBiometric && (
              <button type="button" onClick={handleVerifyBiometric} className={hasPin ? SECONDARY_BTN : PRIMARY_BTN}>
                {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
                <span>{biometricFailed ? 'Reintentar con huella' : 'Verificar con huella'}</span>
              </button>
            )}
            {!hasBiometric && !hasPin && (
              <button type="button" onClick={afterVerified} className={PRIMARY_BTN}>
                Continuar
              </button>
            )}
          </div>
        )}

        {(step === 'newPin' || step === 'confirmPin') && (
          <PinCodeInput
            key={step}
            value={pin}
            onChange={step === 'newPin' ? handleNewPin : (v) => void handleConfirmPin(v)}
            disabled={isBusy}
            autoFocus
            ariaLabel={step === 'newPin' ? 'Nuevo código de 4 dígitos' : 'Repite el código de 4 dígitos'}
          />
        )}

        {step === 'biometric' && pendingRecord && (
          <div className="space-y-2.5">
            <button type="button" onClick={handleRegisterBiometric} className={PRIMARY_BTN}>
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
              <span>
                {isBusy
                  ? 'Esperando huella... (pulsa para reintentar)'
                  : biometricFailed
                  ? 'Reintentar registro de huella'
                  : 'Registrar huella'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                attemptIdRef.current += 1
                clearSafetyTimer()
                abortActiveWebAuthnRequest()
                finalizePinOnly(pendingRecord)
              }}
              className={SECONDARY_BTN}
            >
              <KeyRound className="h-4 w-4" />
              <span>Usar solo el código</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
