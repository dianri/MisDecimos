import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import {
  EMAIL_LINK_USED_MESSAGE,
  LOGIN_ERROR_STORAGE_KEY,
  parseEmailLinkParams,
  parseHashSession,
  stripEmailLinkParams,
} from '../lib/emailLinkAuth'
import type { Database } from '../types/database.types'
import {
  CURRENT_TERMS_VERSION,
  getLocalAcceptedTermsVersion,
} from '../lib/termsAndConditions'

export type Profile = Database['public']['Tables']['profiles']['Row']

interface AuthContextType {
  session: Session | null
  user: User | null
  profile: Profile | null
  isLoading: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)

  // Captura y persistencia de deep-links de invitación pendientes
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      const searchInvite = url.searchParams.get('invite')
      if (searchInvite) {
        sessionStorage.setItem('pending_invite_token', searchInvite)
      } else {
        // Soporte para rutas tipo /invite/:token, /reclamar/:token o #/invite/:token
        const pathname = window.location.pathname
        const hash = window.location.hash
        const matchPath = pathname.match(/\/(?:invite|reclamar|invitacion|claim)\/([a-zA-Z0-9_-]+)/)
        const matchHash = hash.match(/(?:invite|reclamar|invitacion|claim)\/([a-zA-Z0-9_-]+)/)
        const token = matchPath?.[1] || matchHash?.[1]
        if (token) {
          sessionStorage.setItem('pending_invite_token', token)
        }
      }
    } catch (e) {
      console.warn('No se pudo verificar el deep-link de invitación:', e)
    }
  }, [])

  // Cargar el perfil propio (RPC get_my_profile)
  const fetchProfile = useCallback(async (userId: string) => {
    try {
      // El correo y el teléfono solo se leen con la RPC del perfil propio (no por la tabla).
      const { data, error } = await supabase.rpc('get_my_profile').maybeSingle<Profile>()
      if (data && data.id !== userId) return

      if (error) {
        console.error('Error al recuperar perfil de usuario:', error)
      } else if (data) {
        const localTerms = getLocalAcceptedTermsVersion()
        if (
          localTerms === CURRENT_TERMS_VERSION &&
          data.terms_version !== CURRENT_TERMS_VERSION
        ) {
          const acceptedAtIso = new Date().toISOString()
          const { error: termsErr } = await supabase
            .from('profiles')
            .update({
              terms_accepted_at: acceptedAtIso,
              terms_version: CURRENT_TERMS_VERSION,
            })
            .eq('id', userId)

          if (!termsErr) {
            setProfile({
              ...data,
              terms_accepted_at: acceptedAtIso,
              terms_version: CURRENT_TERMS_VERSION,
            })
            return
          }
        }
        setProfile(data)
      }
    } catch (err) {
      console.error('Excepción al recuperar perfil:', err)
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      await fetchProfile(user.id)
    }
  }, [user?.id, fetchProfile])

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut()
      setSession(null)
      setUser(null)
      setProfile(null)
    } catch (err) {
      console.error('Error al cerrar sesión:', err)
    }
  }, [])

  useEffect(() => {
    // 0. Enlace de acceso del correo (/entrar?token_hash=…): la propia app valida el acceso para
    //    que la sesión quede aquí (también en la app de Android) y no en el navegador del correo
    let isVerifyingEmailLink = false
    const verifyEmailLink = async () => {
      if (typeof window === 'undefined') return
      const link = parseEmailLinkParams(window.location)
      if (!link) return
      // Mientras se valida no se muestra la pantalla de entrada
      isVerifyingEmailLink = true
      window.history.replaceState(window.history.state, '', stripEmailLinkParams(window.location))
      const { error } = await supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })
      if (error) {
        console.error('Enlace de acceso no válido:', error.message)
        try {
          sessionStorage.setItem(LOGIN_ERROR_STORAGE_KEY, EMAIL_LINK_USED_MESSAGE)
        } catch {
          /* sin sessionStorage */
        }
      }
    }

    // 1. Obtener sesión activa al cargar (tras validar el enlace del correo, si lo hay)
    void verifyEmailLink()
      .catch((err) => console.error('Error al validar el enlace de acceso:', err))
      .then(() => {
        isVerifyingEmailLink = false
        return supabase.auth.getSession()
      })
      .then((result) => {
        const initialSession = result?.data.session ?? null
        setSession(initialSession)
        setUser(initialSession?.user ?? null)
        if (initialSession?.user?.id) {
          fetchProfile(initialSession.user.id).finally(() => setIsLoading(false))
        } else {
          setIsLoading(false)
        }
      })

    // 1 bis. Enlace antiguo con la sesión en el fragmento cuando la app ya estaba abierta:
    //        solo cambia el «#…» sin recargar la página, así que se recoge aquí
    const handleHashSession = () => {
      const tokens = parseHashSession(window.location.hash)
      if (!tokens) return
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      void supabase.auth.setSession(tokens).catch((err) => console.error('Error al recoger la sesión del enlace:', err))
    }
    window.addEventListener('hashchange', handleHashSession)

    // 2. Suscribirse a cambios de estado de autenticación
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, currentSession) => {
        setSession(currentSession)
        setUser(currentSession?.user ?? null)

        if (currentSession?.user?.id) {
          await fetchProfile(currentSession.user.id)
        } else {
          setProfile(null)
        }
        if (!isVerifyingEmailLink) setIsLoading(false)
      }
    )

    return () => {
      subscription.unsubscribe()
      window.removeEventListener('hashchange', handleHashSession)
    }
  }, [fetchProfile])

  const value = {
    session,
    user,
    profile,
    isLoading,
    refreshProfile,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth debe ser utilizado dentro de un AuthProvider')
  }
  return context
}
