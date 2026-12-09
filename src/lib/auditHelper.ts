export type AuditCategory = 'all' | 'ticket' | 'share' | 'legal' | 'prize'

export type AuditIconName =
  | 'ticket'
  | 'trash'
  | 'edit'
  | 'user-plus'
  | 'pie-chart'
  | 'send'
  | 'badge-check'
  | 'x'
  | 'alert'
  | 'check-check'
  | 'shield-alert'
  | 'shield-check'
  | 'camera'
  | 'pen'
  | 'trophy'
  | 'clock'

export interface AuditEventPresentation {
  title: string
  category: Exclude<AuditCategory, 'all'>
  iconName: AuditIconName
  colorClass: string
  bgClass: string
  borderClass: string
}

export interface AuditTicketLike {
  id: string
  number: string
  draw_name: string
  draw_date?: string
  status?: string
  prize_amount_cents?: number
}

export interface AuditProfileLike {
  display_name: string | null
  email?: string | null
  avatar_url?: string | null
}

export interface AuditEventLike {
  id: string
  action: string
  ticket_id: string | null
  percentage?: number | null
  metadata: Record<string, unknown> | unknown
  created_at: string
  ticket?: AuditTicketLike | null
  actor?: AuditProfileLike | null
  target?: AuditProfileLike | null
}

export interface ResolvedAuditTicketInfo {
  ticketId: string | null
  ticketNumber: string | null
  drawName: string | null
  isDeleted: boolean
}

const ACTION_MAP: Record<string, AuditEventPresentation> = {
  // --- Ciclo de vida de décimos ---
  TICKET_CREATED: {
    title: 'Décimo registrado',
    category: 'ticket',
    iconName: 'ticket',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/25 dark:border-[#C5A880]/30',
  },
  DECIMO_CREADO: {
    title: 'Décimo registrado',
    category: 'ticket',
    iconName: 'ticket',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/25 dark:border-[#C5A880]/30',
  },
  DECIMO_EDITADO: {
    title: 'Datos del décimo editados',
    category: 'ticket',
    iconName: 'ticket',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/25 dark:border-[#C5A880]/30',
  },
  REPARTO_IGUALADO: {
    title: 'Reparto igualado',
    category: 'ticket',
    iconName: 'ticket',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/25 dark:border-[#C5A880]/30',
  },
  ESCANEO_CODIGO_BARRAS: {
    title: 'Escaneo GS1-128',
    category: 'ticket',
    iconName: 'ticket',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/25 dark:border-[#C5A880]/30',
  },
  TICKET_UPDATED: {
    title: 'Décimo actualizado',
    category: 'ticket',
    iconName: 'edit',
    colorClass: 'text-sky-700 dark:text-sky-300',
    bgClass: 'bg-sky-50 dark:bg-sky-500/15',
    borderClass: 'border-sky-200 dark:border-sky-500/30',
  },
  TICKET_DELETED: {
    title: 'Décimo eliminado',
    category: 'ticket',
    iconName: 'trash',
    colorClass: 'text-red-700 dark:text-red-300',
    bgClass: 'bg-red-50 dark:bg-red-500/15',
    borderClass: 'border-red-200 dark:border-red-500/30',
  },
  ACCOUNT_DELETED: {
    title: 'Cuenta eliminada',
    category: 'ticket',
    iconName: 'trash',
    colorClass: 'text-red-700 dark:text-red-300',
    bgClass: 'bg-red-50 dark:bg-red-500/15',
    borderClass: 'border-red-200 dark:border-red-500/30',
  },

  // --- Ciclo de vida de participaciones ---
  SHARE_INVITED: {
    title: 'Invitación creada',
    category: 'share',
    iconName: 'user-plus',
    colorClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-500/15',
    borderClass: 'border-blue-200 dark:border-blue-500/30',
  },
  SHARE_CREATED: {
    title: 'Participación creada',
    category: 'share',
    iconName: 'user-plus',
    colorClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-500/15',
    borderClass: 'border-blue-200 dark:border-blue-500/30',
  },
  PARTICIPACION_CREADA: {
    title: 'Invitación creada',
    category: 'share',
    iconName: 'user-plus',
    colorClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-500/15',
    borderClass: 'border-blue-200 dark:border-blue-500/30',
  },
  REPARTO_IGUALITARIO: {
    title: 'Reparto a partes iguales',
    category: 'share',
    iconName: 'pie-chart',
    colorClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-50 dark:bg-blue-500/15',
    borderClass: 'border-blue-200 dark:border-blue-500/30',
  },
  INVITACION_ENVIADA: {
    title: 'Invitación generada',
    category: 'share',
    iconName: 'send',
    colorClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  SHARE_ACCEPTED: {
    title: 'Participación aceptada',
    category: 'share',
    iconName: 'badge-check',
    colorClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-500/15',
    borderClass: 'border-emerald-200 dark:border-emerald-500/30',
  },
  PARTICIPACION_ACEPTADA: {
    title: 'Participación aceptada',
    category: 'share',
    iconName: 'badge-check',
    colorClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-500/15',
    borderClass: 'border-emerald-200 dark:border-emerald-500/30',
  },
  SHARE_REJECTED: {
    title: 'Participación rechazada',
    category: 'share',
    iconName: 'x',
    colorClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-50 dark:bg-rose-500/15',
    borderClass: 'border-rose-200 dark:border-rose-500/30',
  },
  PARTICIPACION_RECHAZADA: {
    title: 'Participación rechazada',
    category: 'share',
    iconName: 'x',
    colorClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-50 dark:bg-rose-500/15',
    borderClass: 'border-rose-200 dark:border-rose-500/30',
  },
  SHARE_CANCELLED: {
    title: 'Invitación cancelada',
    category: 'share',
    iconName: 'trash',
    colorClass: 'text-gray-700 dark:text-gray-300',
    bgClass: 'bg-gray-100 dark:bg-white/10',
    borderClass: 'border-gray-300 dark:border-white/15',
  },
  PARTICIPACION_CANCELADA: {
    title: 'Invitación cancelada',
    category: 'share',
    iconName: 'trash',
    colorClass: 'text-gray-700 dark:text-gray-300',
    bgClass: 'bg-gray-100 dark:bg-white/10',
    borderClass: 'border-gray-300 dark:border-white/15',
  },
  SHARE_RENOUNCED: {
    title: 'Renuncia a participación',
    category: 'share',
    iconName: 'shield-alert',
    colorClass: 'text-orange-700 dark:text-orange-300',
    bgClass: 'bg-orange-50 dark:bg-orange-500/15',
    borderClass: 'border-orange-200 dark:border-orange-500/30',
  },
  RENUNCIA_VOLUNTARIA_PARTICIPANTE: {
    title: 'Renuncia voluntaria',
    category: 'share',
    iconName: 'shield-alert',
    colorClass: 'text-orange-700 dark:text-orange-300',
    bgClass: 'bg-orange-50 dark:bg-orange-500/15',
    borderClass: 'border-orange-200 dark:border-orange-500/30',
  },
  SOLICITUD_RENUNCIA_ENVIADA: {
    title: 'Solicitud de renuncia',
    category: 'share',
    iconName: 'alert',
    colorClass: 'text-amber-800 dark:text-amber-300',
    bgClass: 'bg-amber-100 dark:bg-amber-500/15',
    borderClass: 'border-amber-300 dark:border-amber-500/30',
  },
  SOLICITUD_RENUNCIA_ACEPTADA: {
    title: 'Renuncia aceptada',
    category: 'share',
    iconName: 'check-check',
    colorClass: 'text-emerald-800 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-500/15',
    borderClass: 'border-emerald-200 dark:border-emerald-500/30',
  },
  SOLICITUD_RENUNCIA_RECHAZADA: {
    title: 'Renuncia rechazada',
    category: 'share',
    iconName: 'shield-alert',
    colorClass: 'text-rose-800 dark:text-rose-300',
    bgClass: 'bg-rose-50 dark:bg-rose-500/15',
    borderClass: 'border-rose-200 dark:border-rose-500/30',
  },

  // --- Firmas y Custodia Legal ---
  ANVERSO_UPLOADED: {
    title: 'Anverso del décimo subido',
    category: 'legal',
    iconName: 'camera',
    colorClass: 'text-indigo-700 dark:text-indigo-300',
    bgClass: 'bg-indigo-50 dark:bg-indigo-500/15',
    borderClass: 'border-indigo-200 dark:border-indigo-500/30',
  },
  CUSTODY_CERTIFIED: {
    title: 'Acuerdo firmado con certificado digital',
    category: 'legal',
    iconName: 'shield-check',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/30 dark:border-[#C5A880]/30',
  },
  HANDWRITTEN_CUSTODY_SIGNED: {
    title: 'Acuerdo firmado (firma táctil)',
    category: 'legal',
    iconName: 'pen',
    colorClass: 'text-[#3A5245] dark:text-[#C5A880]',
    bgClass: 'bg-[#3A5245]/10 dark:bg-[#C5A880]/15',
    borderClass: 'border-[#3A5245]/30 dark:border-[#C5A880]/30',
  },
  HANDWRITTEN_SHARE_SIGNED: {
    title: 'Participación firmada (firma táctil)',
    category: 'legal',
    iconName: 'pen',
    colorClass: 'text-teal-700 dark:text-teal-300',
    bgClass: 'bg-teal-50 dark:bg-teal-500/15',
    borderClass: 'border-teal-200 dark:border-teal-500/30',
  },

  // --- Premios y Cobros ---
  PREMIO_COMPROBADO: {
    title: 'Sorteo comprobado',
    category: 'prize',
    iconName: 'trophy',
    colorClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  PRIZE_UPDATED: {
    title: 'Premio actualizado',
    category: 'prize',
    iconName: 'trophy',
    colorClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  SIMULACION_PREMIO_RESTABLECIDA: {
    title: 'Simulación de premio restablecida',
    category: 'prize',
    iconName: 'clock',
    colorClass: 'text-gray-700 dark:text-gray-300',
    bgClass: 'bg-gray-100 dark:bg-white/10',
    borderClass: 'border-gray-300 dark:border-white/15',
  },
  SOLICITUD_VALIDAR_COBRO: {
    title: 'Recordatorio de cobro',
    category: 'prize',
    iconName: 'clock',
    colorClass: 'text-amber-800 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  SOLICITUD_CONFIRMACION_COBRO: {
    title: 'Solicitud de confirmación de cobro',
    category: 'prize',
    iconName: 'clock',
    colorClass: 'text-amber-800 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  COBRO_PREMIO_CONFIRMADO: {
    title: 'Cobro de premio confirmado',
    category: 'prize',
    iconName: 'badge-check',
    colorClass: 'text-emerald-800 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-500/15',
    borderClass: 'border-emerald-200 dark:border-emerald-500/30',
  },
  COBRO_PREMIO_DESMARCADO: {
    title: 'Cobro de premio desmarcado',
    category: 'prize',
    iconName: 'clock',
    colorClass: 'text-amber-800 dark:text-amber-300',
    bgClass: 'bg-amber-50 dark:bg-amber-500/15',
    borderClass: 'border-amber-200 dark:border-amber-500/30',
  },
  SHARE_SETTLED: {
    title: 'Participación liquidada',
    category: 'prize',
    iconName: 'badge-check',
    colorClass: 'text-emerald-800 dark:text-emerald-300',
    bgClass: 'bg-emerald-50 dark:bg-emerald-500/15',
    borderClass: 'border-emerald-200 dark:border-emerald-500/30',
  },
  DECIMO_LIQUIDADO: {
    title: 'Décimo liquidado',
    category: 'prize',
    iconName: 'shield-check',
    colorClass: 'text-emerald-900 dark:text-emerald-200',
    bgClass: 'bg-emerald-100 dark:bg-emerald-500/20',
    borderClass: 'border-emerald-300 dark:border-emerald-500/40',
  },
}

export function resolveAuditEventMeta(action: string): AuditEventPresentation {
  const known = ACTION_MAP[action]
  if (known) return known

  return {
    title: action ? action.replace(/_/g, ' ') : 'Evento de auditoría',
    category: 'ticket',
    iconName: 'clock',
    colorClass: 'text-[#1D1D1F] dark:text-[#F5F5F7]',
    bgClass: 'bg-[#F5F5F7] dark:bg-[#2C2C2E]',
    borderClass: 'border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10',
  }
}

export function getAuditMetadataRecord(metadata: unknown): Record<string, unknown> {
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    return metadata as Record<string, unknown>
  }
  return {}
}

export function resolveAuditTicketInfo(evt: AuditEventLike): ResolvedAuditTicketInfo {
  const meta = getAuditMetadataRecord(evt.metadata)
  const metaNumber =
    typeof meta.ticket_number === 'string' && meta.ticket_number.trim()
      ? meta.ticket_number.trim()
      : null
  const metaDrawName =
    typeof meta.draw_name === 'string' && meta.draw_name.trim()
      ? meta.draw_name.trim()
      : null

  if (evt.ticket) {
    return {
      ticketId: evt.ticket.id,
      ticketNumber: evt.ticket.number,
      drawName: evt.ticket.draw_name || metaDrawName,
      isDeleted: false,
    }
  }

  return {
    ticketId: null,
    ticketNumber: metaNumber,
    drawName: metaDrawName,
    isDeleted: evt.action === 'TICKET_DELETED' || Boolean(metaNumber && !evt.ticket_id),
  }
}

export function filterAuditEvents<T extends AuditEventLike>(
  events: T[],
  options: { category: AuditCategory; query: string }
): T[] {
  const q = options.query.toLowerCase().trim()

  return events.filter((evt) => {
    const presentation = resolveAuditEventMeta(evt.action)
    const categoryMatch =
      options.category === 'all' || presentation.category === options.category

    if (!categoryMatch) return false
    if (!q) return true

    const meta = getAuditMetadataRecord(evt.metadata)
    const ticketInfo = resolveAuditTicketInfo(evt)
    const ticketNum = (ticketInfo.ticketNumber || '').toLowerCase()
    const drawName = (ticketInfo.drawName || '').toLowerCase()
    const actorName = (
      evt.actor?.display_name ||
      (typeof meta.actor_name === 'string' ? meta.actor_name : '') ||
      ''
    ).toLowerCase()
    const actorEmail = (evt.actor?.email || '').toLowerCase()
    const targetName = (
      evt.target?.display_name ||
      (typeof meta.target_name === 'string' ? meta.target_name : '') ||
      ''
    ).toLowerCase()
    const shortCode = String(meta.short_code || '').toLowerCase()
    const label = String(meta.label || '').toLowerCase()
    const verificationCode = String(meta.verification_code || '').toLowerCase()
    const title = presentation.title.toLowerCase()

    return (
      ticketNum.includes(q) ||
      drawName.includes(q) ||
      actorName.includes(q) ||
      actorEmail.includes(q) ||
      targetName.includes(q) ||
      shortCode.includes(q) ||
      label.includes(q) ||
      verificationCode.includes(q) ||
      title.includes(q)
    )
  })
}
