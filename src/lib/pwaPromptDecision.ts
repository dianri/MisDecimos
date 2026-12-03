import type { PwaPlatform } from '../hooks/usePwaInstallPrompt.ts'

export type PwaPromptMode = 'none' | 'native' | 'in_app_browser' | 'manual_guide'

export interface EvaluatePwaPromptDecisionInput {
  isStandalone: boolean
  isInstalled: boolean
  isDismissed: boolean
  isPushPromptOpen: boolean
  isBlocked: boolean
  shownInSession: boolean
  promptCount: number
  maxPrompts?: number
  hasNativePrompt: boolean
  userAgent?: string
  platform: PwaPlatform
}

export interface PwaPromptDecision {
  shouldOpen: boolean
  shouldMarkSessionShown: boolean
  mode: PwaPromptMode
  reason: string
}

/**
 * Detecta si el navegador actual es un WebView integrado dentro de otra app en Android
 * (WhatsApp, Telegram, Instagram, Facebook, etc.).
 */
export function isAndroidInAppBrowser(userAgent: string): boolean {
  if (!userAgent || !/Android/i.test(userAgent)) return false
  return /(; wv\)|WebView|FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Telegram|Line\/|Twitter|Snapchat|BytedanceWebview|Musical_ly)/i.test(
    userAgent
  )
}

/**
 * Indica si el User-Agent corresponde a un dispositivo Android.
 */
export function isAndroidUserAgent(userAgent: string): boolean {
  return Boolean(userAgent && /Android/i.test(userAgent))
}

/**
 * Determina si el botón de instalación PWA en la pantalla de Login debe mostrarse.
 */
export function shouldShowLoginInstallButton(isStandalone: boolean): boolean {
  return !isStandalone
}

/**
 * Evalúa de forma pura si debe abrirse automáticamente el instalador PWA,
 * en qué modo (nativo, navegador integrado o guía manual) y si debe consumirse
 * la marca de sesión (`misdecimos_pwa_prompt_shown_session`).
 */
export function evaluatePwaPromptDecision(
  input: EvaluatePwaPromptDecisionInput
): PwaPromptDecision {
  const maxPrompts = input.maxPrompts ?? 3

  if (input.isStandalone || input.isInstalled) {
    return {
      shouldOpen: false,
      shouldMarkSessionShown: false,
      mode: 'none',
      reason: 'already_installed',
    }
  }

  // Nunca quemar la sesión si el modal de notificaciones u otro modal bloquea la apertura
  if (input.isPushPromptOpen || input.isBlocked) {
    return {
      shouldOpen: false,
      shouldMarkSessionShown: false,
      mode: 'none',
      reason: 'blocked_by_other_modal',
    }
  }

  if (input.isDismissed || input.shownInSession || input.promptCount >= maxPrompts) {
    return {
      shouldOpen: false,
      shouldMarkSessionShown: false,
      mode: 'none',
      reason: 'suppressed_or_limit_reached',
    }
  }

  if (input.hasNativePrompt) {
    return {
      shouldOpen: true,
      shouldMarkSessionShown: true,
      mode: 'native',
      reason: 'native_prompt_ready',
    }
  }

  const ua = input.userAgent || ''
  if (isAndroidUserAgent(ua)) {
    if (isAndroidInAppBrowser(ua)) {
      return {
        shouldOpen: true,
        shouldMarkSessionShown: true,
        mode: 'in_app_browser',
        reason: 'android_in_app_browser',
      }
    }
    return {
      shouldOpen: true,
      shouldMarkSessionShown: true,
      mode: 'manual_guide',
      reason: 'android_manual_guide',
    }
  }

  // En escritorio Chromium sin deferredPrompt, no abrir guía automática intrusiva
  if (input.platform === 'chromium') {
    return {
      shouldOpen: false,
      shouldMarkSessionShown: false,
      mode: 'none',
      reason: 'desktop_chromium_without_prompt',
    }
  }

  return {
    shouldOpen: true,
    shouldMarkSessionShown: true,
    mode: 'manual_guide',
    reason: 'platform_manual_guide',
  }
}

/** Preferencia «No volver a mostrar» del modal de instalación al entrar. */
export const LOGIN_INSTALL_OFFER_NEVER_KEY = 'misdecimos_login_install_offer_never'

export function isLoginInstallOfferDisabled(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
    return store?.getItem(LOGIN_INSTALL_OFFER_NEVER_KEY) === 'true'
  } catch {
    return false
  }
}

export function disableLoginInstallOffer(storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null)
    store?.setItem(LOGIN_INSTALL_OFFER_NEVER_KEY, 'true')
  } catch {
    // Sin almacenamiento disponible: el modal volverá a ofrecerse la próxima vez
  }
}

/**
 * Modal de instalación al pulsar «Verificar y entrar»: se ofrece siempre que la app se use
 * desde el navegador, no conste instalada y el usuario no haya marcado «No volver a mostrar».
 */
export function shouldOfferInstallAtLogin(params: {
  isStandalone: boolean
  isInstalledDetected: boolean
  isNeverShowChecked: boolean
}): boolean {
  return !params.isStandalone && !params.isInstalledDetected && !params.isNeverShowChecked
}
