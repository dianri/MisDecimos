export type CustodySignatureMethod = 'digital' | 'handwritten'

export interface CustodyNotificationShare {
  user_id?: string | null
  role?: string | null
  status?: string | null
}

export interface CustodyNotificationPayload {
  user_id: string
  ticket_id: string
  type: 'CUSTODY_CERTIFIED'
  title: string
  body: string
  action_url: string
  metadata: {
    ticket_id: string
    tab: 'certification'
    signature_method: CustodySignatureMethod
    verification_code: string | null
  }
}

/**
 * Construye las notificaciones in-app y Web Push (`public.notifications`)
 * para todos los partícipes activos cuando el depositario firma o certifica un décimo.
 */
export function buildCustodySignedNotifications(params: {
  ticket: { id: string; number: string; draw_name: string }
  shares: CustodyNotificationShare[]
  signerUserId: string
  method: CustodySignatureMethod
  verificationCode?: string | null
}): CustodyNotificationPayload[] {
  const { ticket, shares, signerUserId, method, verificationCode } = params
  const seenUserIds = new Set<string>()
  const payloads: CustodyNotificationPayload[] = []

  const title =
    method === 'digital'
      ? 'Décimo certificado digitalmente'
      : 'Décimo firmado por el depositario'

  const body =
    method === 'digital'
      ? `El depositario ha certificado con certificado digital la custodia del décimo #${ticket.number} (${ticket.draw_name}).`
      : `El depositario ha firmado de forma manuscrita la custodia del décimo #${ticket.number} (${ticket.draw_name}).`

  const actionUrl = `/billetes/${ticket.id}?tab=certification`

  for (const share of shares) {
    const uid = typeof share.user_id === 'string' ? share.user_id.trim() : ''
    if (!uid || uid === signerUserId) continue
    if (seenUserIds.has(uid)) continue

    const roleUpper = String(share.role || '').trim().toUpperCase()
    if (roleUpper === 'PROPIETARIO') continue

    const statusUpper = String(share.status || '').trim().toUpperCase()
    if (statusUpper !== 'ACEPTADA' && statusUpper !== 'ACCEPTED') continue

    seenUserIds.add(uid)
    payloads.push({
      user_id: uid,
      ticket_id: ticket.id,
      type: 'CUSTODY_CERTIFIED',
      title,
      body,
      action_url: actionUrl,
      metadata: {
        ticket_id: ticket.id,
        tab: 'certification',
        signature_method: method,
        verification_code: verificationCode ?? null,
      },
    })
  }

  return payloads
}
