import React, { useEffect, useRef, useState } from 'react'
import { AuthProvider, useAuth } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import { LoginPage } from './pages/LoginPage'
import { LegalPage } from './pages/LegalPage'
import { TesterSignupPage } from './pages/TesterSignupPage'
import { HelpPage } from './pages/HelpPage'
import { getLegalPageFromPath } from './lib/legalPages'
import { isTesterPagePath } from './lib/testerSignup'
import { isHelpPagePath } from './lib/supportMessage'
import { AppShell } from './components/layout/AppShell'
import { TermsReacceptanceGate } from './components/common/TermsReacceptanceGate'
import { BiometricLockScreen } from './components/auth/BiometricLockScreen'
import { registerVisibilitySessionRefresh } from './lib/sessionManager'
import { useAutoAppUpdate } from './hooks/useAutoAppUpdate'
import {
  BIOMETRIC_LOCK_CHANGED_EVENT,
  BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
  hasBiometricCredential,
  readBiometricLockConfig,
  shouldTriggerBiometricLock,
  type BiometricLockConfig,
} from './lib/biometricLockHelper'
import { hasUserPin } from './lib/pinFallbackHelper'
import { Loader2, RefreshCw } from 'lucide-react'

const AppContent: React.FC = () => {
  const { session, user, isLoading, signOut } = useAuth()
  const [biometricConfig, setBiometricConfig] = useState<BiometricLockConfig | null>(() =>
    user?.id ? readBiometricLockConfig(user.id) : null
  )
  const [isUnlockedInSession, setIsUnlockedInSession] = useState(false)
  const [nowTs, setNowTs] = useState(() => Date.now())
  const [unlockToast, setUnlockToast] = useState<string | null>(null)
  const lastBackgroundAtRef = useRef<number | null>(null)

  useEffect(() => {
    if (!unlockToast) return
    const timer = window.setTimeout(() => setUnlockToast(null), 3000)
    return () => window.clearTimeout(timer)
  }, [unlockToast])

  useEffect(() => {
    if (!user?.id) {
      setBiometricConfig(null)
      setIsUnlockedInSession(false)
      lastBackgroundAtRef.current = null
      return
    }
    setBiometricConfig(readBiometricLockConfig(user.id))
  }, [user?.id])

  useEffect(() => {
    const handleConfigChange = () => {
      if (!user?.id) return
      const next = readBiometricLockConfig(user.id)
      setBiometricConfig(next)
      if (next?.enabled) {
        // El usuario acaba de verificar su huella al activarlo en Perfil
        setIsUnlockedInSession(true)
        lastBackgroundAtRef.current = null
      }
    }
    window.addEventListener(BIOMETRIC_LOCK_CHANGED_EVENT, handleConfigChange)
    return () => {
      window.removeEventListener(BIOMETRIC_LOCK_CHANGED_EVENT, handleConfigChange)
    }
  }, [user?.id])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        lastBackgroundAtRef.current = Date.now()
        return
      }
      if (document.visibilityState === 'visible') {
        const currentNow = Date.now()
        setNowTs(currentNow)
        const shouldLock = shouldTriggerBiometricLock({
          isAuthenticated: Boolean(session && user),
          isBiometricEnabled: Boolean(biometricConfig?.enabled),
          isUnlockedInSession,
          lastBackgroundAt: lastBackgroundAtRef.current,
          now: currentNow,
          gracePeriodMs: biometricConfig?.timeoutMs ?? BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
        })
        if (shouldLock) {
          setIsUnlockedInSession(false)
        } else {
          lastBackgroundAtRef.current = null
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [session, user, biometricConfig, isUnlockedInSession])

  // Páginas legales públicas (/privacidad, /terminos): visibles con y sin sesión
  const legalPage = typeof window !== 'undefined' ? getLegalPageFromPath(window.location.pathname) : null
  if (legalPage) {
    return <LegalPage kind={legalPage} />
  }

  // Página pública /testers (programa de testers de Android e instalación en iPhone)
  if (typeof window !== 'undefined' && isTesterPagePath(window.location.pathname)) {
    return <TesterSignupPage />
  }

  // Ayuda, preguntas frecuentes y contacto (/ayuda): pública; el formulario requiere sesión
  if (typeof window !== 'undefined' && isHelpPagePath(window.location.pathname)) {
    if (isLoading) return null
    return <HelpPage />
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F5F7] dark:bg-[#000000] flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-[#3A5245]/10 dark:bg-[#3A5245]/25 text-[#3A5245] dark:text-[#F5F5F7] flex items-center justify-center shadow-sm">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
          <p className="text-xs font-semibold text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
            Cargando Mis Décimos...
          </p>
        </div>
      </div>
    )
  }

  if (!session) {
    return <LoginPage />
  }

  const lockHasBiometric = hasBiometricCredential(biometricConfig)
  const lockHasPin = Boolean(user?.id && hasUserPin(user.id))
  const isBiometricLocked = shouldTriggerBiometricLock({
    isAuthenticated: Boolean(session && user),
    isBiometricEnabled: Boolean(biometricConfig?.enabled),
    isUnlockedInSession,
    lastBackgroundAt: lastBackgroundAtRef.current,
    now: nowTs,
    gracePeriodMs: biometricConfig?.timeoutMs ?? BIOMETRIC_LOCK_DEFAULT_GRACE_MS,
  })

  return (
    <>
      <AppShell />
      <TermsReacceptanceGate />
      {isBiometricLocked && user?.id && (lockHasBiometric || lockHasPin) && (
        <BiometricLockScreen
          userId={user.id}
          hasBiometric={lockHasBiometric}
          hasPin={lockHasPin}
          onUnlock={(method) => {
            setIsUnlockedInSession(true)
            lastBackgroundAtRef.current = null
            setNowTs(Date.now())
            if (method === 'pin') {
              setUnlockToast('Desbloqueado con código de 4 dígitos')
            }
          }}
          onSignOut={signOut}
        />
      )}
      {unlockToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[60] rounded-full bg-[#1D1D1F] dark:bg-[#F5F5F7] text-[#F5F5F7] dark:text-[#1D1D1F] px-4 py-2.5 text-xs font-semibold shadow-xl whitespace-nowrap"
        >
          {unlockToast}
        </div>
      )}
    </>
  )
}

export const App: React.FC = () => {
  const { updatingMessage } = useAutoAppUpdate()

  useEffect(() => {
    return registerVisibilitySessionRefresh()
  }, [])

  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
        {updatingMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2.5 rounded-full bg-[#1D1D1F] dark:bg-[#F5F5F7] text-[#F5F5F7] dark:text-[#1D1D1F] px-4 py-2.5 text-xs font-semibold shadow-xl border border-white/10 dark:border-black/10 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>{updatingMessage}</span>
          </div>
        )}
      </AuthProvider>
    </ThemeProvider>
  )
}
