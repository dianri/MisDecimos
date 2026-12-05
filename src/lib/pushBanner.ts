/**
 * Botón «Activar notificaciones» en la pantalla de Notificaciones (v1.31.0).
 * - `activate`: el dispositivo admite avisos y no están activados (permiso sin conceder o
 *   desactivados en el perfil): se muestra el botón para activarlos.
 * - `blocked`: el permiso está denegado en el navegador o la app; no se puede pedir de nuevo
 *   desde la página, así que se explica cómo activarlo en los ajustes.
 * - `hidden`: ya están activados o el dispositivo no los admite.
 */
export type PushBannerState = 'hidden' | 'activate' | 'blocked'

export function resolvePushBannerState(input: {
  supported: boolean
  permission: NotificationPermission
  pushEnabled: boolean
}): PushBannerState {
  if (!input.supported) return 'hidden'
  if (input.permission === 'denied') return 'blocked'
  if (input.permission === 'granted' && input.pushEnabled) return 'hidden'
  return 'activate'
}
