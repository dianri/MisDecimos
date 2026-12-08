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

/** «Sorteo Extraordinario de Navidad 2026» → «Sorteo de Navidad 2026» (más corto en el mensaje). */
export function shortDrawName(drawName?: string | null): string {
  const raw = String(drawName || '').trim()
  if (!raw) return 'el sorteo'
  return raw.replace(/^Sorteo\s+Extraordinario\s+de(l)?\s+/i, (_m, l) => `Sorteo de${l ? 'l' : ''} `)
}

function formatSharePct(value: number): string {
  const n = Number(value) || 0
  return n.toLocaleString('es-ES', { maximumFractionDigits: 2 })
}

/**
 * Mensaje para compartir una participación por WhatsApp u otras apps (v1.37.0):
 * «🎄 ¡Hola! Te he pasado una participación del 25% del décimo 28939 para el Sorteo de Navidad 2026.
 *
 *  👉 Confírmala aquí: https://www.misdecimos.es/invite/…»
 * El código de 6 dígitos no se envía: quien recibe el enlace acepta desde él.
 */
export function buildWhatsAppShareMessage(params: WhatsAppShareParams): string {
  const treeEmoji = '\u{1F384}'
  const pointEmoji = '\u{1F449}'
  const ticketPart = params.ticketNumber ? ` del décimo ${params.ticketNumber}` : ''
  return [
    `${treeEmoji} ¡Hola! Te he pasado una participación del ${formatSharePct(params.percentage)}%${ticketPart} para ${params.drawName ? `el ${shortDrawName(params.drawName)}` : 'el sorteo'}.`,
    `${pointEmoji} Confírmala aquí: ${params.shareUrl}`,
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
  const title = 'Mis Décimos'
  const url = APP_PUBLIC_ORIGIN
  const treeEmoji = '\u{1F384}'
  const text = `${treeEmoji} Estas Navidades, organiza, comparte y comprueba tu lotería sin líos en Mis Décimos.`
  const clipboardText = `${text} ${url}/`
  return {
    title,
    url,
    text,
    clipboardText,
  }
}
