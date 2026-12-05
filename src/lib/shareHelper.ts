/**
 * Utilidades para compartir participaciones e invitaciones en MisDecimos.
 * Se utilizan secuencias de escape Unicode explícitas (\u{...}) para garantizar
 * que los emojis se codifiquen adecuadamente en UTF-8 en todas las plataformas.
 */

import { APP_PUBLIC_ORIGIN } from './appDomain.ts'

export interface WhatsAppShareParams {
  percentage: number
  ticketNumber?: string | null
  drawName?: string | null
  /** Ya no se incluye en el mensaje (v1.29.0): el enlace basta y el código confundía. */
  shortCode?: string | null
  shareUrl: string
}

export function buildInviteShareUrl(inviteToken: string, origin?: string): string {
  const resolvedOrigin =
    origin && origin.trim().length > 0
      ? origin.trim().replace(/\/+$/, '')
      : APP_PUBLIC_ORIGIN
  return `${resolvedOrigin}/invite/${encodeURIComponent(inviteToken.trim())}`
}

/**
 * Construye el mensaje oficial formateado para compartir por WhatsApp u otras apps.
 * Utiliza los emojis oficiales de la aplicación mediante escapes Unicode UTF-8 seguros:
 * \u{1F3AB} -> 🎟️ (Boleto/Décimo)
 * \u{1F449} -> 👉 (Dedo indicador/Enlace para aceptar)
 * El código de 6 dígitos no se envía: quien recibe el enlace acepta desde él, y el código
 * se sigue pudiendo copiar en la app para compartirlo por otra vía («Usar código»).
 */
export function buildWhatsAppShareMessage(params: WhatsAppShareParams): string {
  const ticketDisplay = params.ticketNumber ? ` Nº ${params.ticketNumber}` : ''
  const drawDisplay = params.drawName || 'Lotería'

  const ticketEmoji = '\u{1F3AB}'
  const pointEmoji = '\u{1F449}'

  return [
    `${ticketEmoji} ¡Te he compartido una participación del ${params.percentage}% para el décimo${ticketDisplay} de ${drawDisplay} en MisDecimos!`,
    `${pointEmoji} Acepta tu participación al instante aquí: ${params.shareUrl}`,
  ].join('\n\n')
}

/**
 * Genera la URL con codificación URI limpia para api.whatsapp.com
 */
export function buildWhatsAppShareUrl(message: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`
}

export interface AppSharePayload {
  title: string
  url: string
  text: string
  clipboardText: string
}

/**
 * Construye el payload para compartir la aplicación MisDécimos desde el modo instalado (standalone).
 */
export function buildAppSharePayload(): AppSharePayload {
  const title = 'MisDécimos'
  const url = APP_PUBLIC_ORIGIN
  const ticketEmoji = '\u{1F3AB}'
  const text = `${ticketEmoji} Gestiona y comparte tus décimos de Lotería Nacional con custodia legal y firma digital en MisDécimos.`
  const clipboardText = `${text}\n${url}`
  return {
    title,
    url,
    text,
    clipboardText,
  }
}
