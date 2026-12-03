/**
 * Textos y reglas de la sección unificada «Certificar» de la pestaña Certificación.
 * Las declaraciones se muestran en pantalla y se imprimen en el Documento Legal (PDF).
 * Los documentos ya firmados no guardan este texto: el PDF se genera al descargarlo.
 */
export const CERTIFY_SECTION_TITLE = 'Certificar'
export const CERTIFY_MODAL_TITLE = 'Certificar el décimo'
export const HANDWRITTEN_LEGAL_HINT = 'Acuerdo privado: se recomienda certificado digital'
export const OWNER_PHOTO_REQUIRED_HINT =
  'Añade la foto del décimo en la sección superior para habilitar la firma.'
export const PARTICIPANT_PHOTO_REQUIRED_HINT =
  'La firma se habilitará cuando el propietario suba la foto del décimo.'
export const PARTICIPANT_WAITING_OWNER_HINT =
  'Podrás firmar tu participación cuando el propietario haya firmado el décimo.'

export interface DeclarationTicket {
  number: string
  draw_name?: string | null
  draw_date?: string | null
  /** Décimos del mismo número registrados juntos (1-10). */
  decimo_count?: number | null
}

function ticketSubject(ticket: DeclarationTicket): string {
  const count = Math.min(10, Math.max(1, Math.floor(Number(ticket.decimo_count) || 1)))
  return count > 1
    ? `los ${count} décimos del nº ${ticket.number}`
    : `el décimo nº ${ticket.number}`
}

function drawSuffix(ticket: DeclarationTicket): string {
  const parts = [ticket.draw_name, ticket.draw_date]
    .map((p) => String(p ?? '').trim())
    .filter(Boolean)
  return parts.length ? ` (${parts.join(', ')})` : ''
}

export function buildOwnerDeclaration(ticket: DeclarationTicket): string {
  return `Declaro bajo mi responsabilidad tener en propiedad ${ticketSubject(ticket)}${drawSuffix(ticket)} y haber compartido las participaciones registradas en Mis Décimos.`
}

export function buildParticipantDeclaration(
  ticket: DeclarationTicket,
  percentage: number | string | null | undefined
): string {
  const pct = Number(percentage ?? 0) || 0
  return `Confirmo mi participación del ${pct}% sobre ${ticketSubject(ticket)}${drawSuffix(ticket)}, compartida por su propietario en Mis Décimos.`
}

export interface CertifyActionsInput {
  isOwner: boolean
  /** Hay foto del anverso disponible (subida o pendiente de subir por el propietario). */
  hasPhoto: boolean
  /** El propietario ya firmó con certificado digital. */
  ownerDigitallySigned: boolean
  /** El propietario ya firmó de forma manuscrita. */
  ownerHandwrittenSigned: boolean
  /** El usuario actual ya firmó con certificado digital (propietario o partícipe). */
  currentUserDigitallySigned: boolean
  /** El usuario actual ya firmó de forma manuscrita. */
  currentUserHandwrittenSigned: boolean
  /** Estado de la participación del usuario (solo partícipes). */
  userShareStatus?: string | null
}

export interface CertifyActions {
  /** Se muestran los botones de firma (aunque estén deshabilitados). */
  showSignOptions: boolean
  canSignHandwritten: boolean
  canSignDigital: boolean
  /** Motivo visible por el que los botones están deshabilitados (null si no lo están). */
  disabledReason: string | null
  /** El partícipe debe pedir al propietario que firme antes. */
  needsOwnerSignature: boolean
}

/**
 * Decide qué opciones de firma ve el usuario en la sección «Certificar».
 * - Ambas firmas exigen la foto del décimo (solo la sube el propietario).
 * - El partícipe puede firmar cuando el propietario ha firmado con cualquiera de los dos métodos.
 */
export function evaluateCertifyActions(input: CertifyActionsInput): CertifyActions {
  const ownerSigned = input.ownerDigitallySigned || input.ownerHandwrittenSigned

  if (!input.isOwner) {
    const status = String(input.userShareStatus || '').toUpperCase()
    if (status !== 'ACEPTADA') {
      return {
        showSignOptions: false,
        canSignHandwritten: false,
        canSignDigital: false,
        disabledReason: null,
        needsOwnerSignature: false,
      }
    }
    if (!ownerSigned) {
      return {
        showSignOptions: false,
        canSignHandwritten: false,
        canSignDigital: false,
        disabledReason: PARTICIPANT_WAITING_OWNER_HINT,
        needsOwnerSignature: true,
      }
    }
  }

  const showHandwritten = !input.currentUserHandwrittenSigned
  const showDigital = !input.currentUserDigitallySigned
  const photoMissing = !input.hasPhoto
  return {
    showSignOptions: showHandwritten || showDigital,
    canSignHandwritten: showHandwritten && !photoMissing,
    canSignDigital: showDigital && !photoMissing,
    disabledReason: photoMissing
      ? input.isOwner
        ? OWNER_PHOTO_REQUIRED_HINT
        : PARTICIPANT_PHOTO_REQUIRED_HINT
      : null,
    needsOwnerSignature: false,
  }
}
