import { getShareBadgeState, getShareDisplayName, type ShareDisplayCandidate } from './shareDisplayHelper.ts'
import { pickLatestHandwrittenSignature } from './sharingRules.ts'

/**
 * Lista unificada «Firmas» de la pestaña Certificación (v1.21.0): propietario, partícipes e
 * invitaciones pendientes, con sus firmas manuscritas y con certificado digital.
 * Módulo puro para poder probarlo sin DOM.
 */

export interface SignatureRowShare extends ShareDisplayCandidate {
  id: string
  role?: string | null
  user_id?: string | null
  percentage: number | string
  status?: string | null
}

export interface SignatureRowHandwritten {
  id: string
  signer_role: string
  participation_id?: string | null
  full_name: string
  nif: string
  signature_image_b64: string
  signed_at?: string | null
}

export interface SignatureRowCertification {
  custodian_name: string
  custodian_nif: string
}

export interface SignatureRowDigitalEvent {
  actor_name?: string | null
  actor_nif?: string | null
}

export type SignatureRowTone = 'signed' | 'neutral' | 'pending' | 'sent' | 'renounced'

export interface SignatureRow {
  key: string
  kind: 'owner' | 'participant' | 'invite'
  /** Primera línea: el nombre del propietario («Ana») o el de la participación. */
  title: string
  percentage: number
  /** Segunda línea: identidad firmante o estado. */
  detail: string
  badgeLabel: string
  badgeTone: SignatureRowTone
  hasHandwritten: boolean
  hasDigital: boolean
  /** Trazo de la firma manuscrita (data URL) para la miniatura. */
  handwrittenImage: string | null
}

export interface BuildSignatureRowsInput {
  ownerShare?: SignatureRowShare | null
  ownerFallbackName?: string | null
  participantShares: SignatureRowShare[]
  pendingInvites: SignatureRowShare[]
  certification: SignatureRowCertification | null
  handwrittenSignatures: SignatureRowHandwritten[]
  digitalByShareId: Map<string, SignatureRowDigitalEvent>
  /** v1.35.0: participaciones firmadas que han mejorado y deben volver a firmarse. */
  resignShareIds?: ReadonlySet<string>
}

function identity(name?: string | null, nif?: string | null): string {
  return [String(name || '').trim(), String(nif || '').trim()].filter(Boolean).join(' · ')
}

export function buildSignatureRows(input: BuildSignatureRowsInput): SignatureRow[] {
  const rows: SignatureRow[] = []

  // 1. Propietario (primera fila)
  const ownerHw = pickLatestHandwrittenSignature(input.handwrittenSignatures, { role: 'custodian' }) || null
  const ownerHasDigital = Boolean(input.certification)
  const ownerName =
    input.ownerShare?.profiles?.display_name ||
    input.ownerShare?.profiles?.email?.split('@')[0] ||
    input.ownerFallbackName ||
    input.certification?.custodian_name ||
    ''
  const ownerSigned = ownerHasDigital || Boolean(ownerHw)
  rows.push({
    key: `owner-${input.ownerShare?.id ?? 'owner'}`,
    kind: 'owner',
    title: ownerName || 'Propietario',
    percentage: Number(input.ownerShare?.percentage ?? 100),
    // El certificado digital tiene precedencia sobre la identidad escrita a mano
    detail: ownerHasDigital
      ? identity(input.certification?.custodian_name, input.certification?.custodian_nif)
      : ownerHw
      ? identity(ownerHw.full_name, ownerHw.nif)
      : 'Sin firmar',
    badgeLabel: ownerSigned ? 'Firmado' : 'Sin firmar',
    badgeTone: ownerSigned ? 'signed' : 'neutral',
    hasHandwritten: Boolean(ownerHw),
    hasDigital: ownerHasDigital,
    handwrittenImage: ownerHw?.signature_image_b64 || null,
  })

  // 2. Participaciones (aceptadas, renunciadas o pendientes de aceptar)
  input.participantShares.forEach((s, idx) => {
    const name = getShareDisplayName(s, idx)
    const pct = Number(s.percentage)
    const status = String(s.status || '').trim().toUpperCase()

    if (status === 'RENUNCIADA') {
      rows.push({
        key: s.id,
        kind: 'participant',
        title: name,
        percentage: pct,
        detail: 'Participación renunciada',
        badgeLabel: 'Rechazada',
        badgeTone: 'renounced',
        hasHandwritten: false,
        hasDigital: false,
        handwrittenImage: null,
      })
      return
    }

    const digital = input.digitalByShareId.get(s.id) || null
    // Historial de firmas manuscritas (v1.35.0): se muestra la más reciente
    const hw =
      pickLatestHandwrittenSignature(input.handwrittenSignatures, {
        role: 'participant',
        participationId: s.id,
      }) || null
    const signed = Boolean(digital || hw)
    const accepted = status === 'ACEPTADA'
    // Sigue contando como firmada, pero se avisa de que debe volver a firmar
    const needsResign = signed && accepted && Boolean(input.resignShareIds?.has(s.id))

    rows.push({
      key: s.id,
      kind: 'participant',
      title: name,
      percentage: pct,
      detail: needsResign
        ? 'Ha mejorado su participación · debe volver a firmar'
        : digital
        ? identity(digital.actor_name, digital.actor_nif)
        : hw
        ? identity(hw.full_name, hw.nif)
        : accepted
        ? 'Aceptada · sin firmar'
        : 'Pendiente de aceptar',
      badgeLabel: needsResign ? 'Volver a firmar' : signed ? 'Firmada' : accepted ? 'Aceptada' : 'Pendiente',
      badgeTone: needsResign ? 'pending' : signed ? 'signed' : accepted ? 'neutral' : 'pending',
      hasHandwritten: Boolean(hw),
      hasDigital: Boolean(digital),
      handwrittenImage: hw?.signature_image_b64 || null,
    })
  })

  // 3. Invitaciones pendientes
  input.pendingInvites.forEach((inv, idx) => {
    const sent = getShareBadgeState(inv) === 'ENVIADA'
    rows.push({
      key: `invite-${inv.id}`,
      kind: 'invite',
      title: getShareDisplayName(inv, input.participantShares.length + idx),
      percentage: Number(inv.percentage),
      detail: sent ? 'Invitación enviada · Pendiente de aceptar' : 'Pendiente de aceptar',
      badgeLabel: sent ? 'Enviada' : 'Pendiente',
      badgeTone: sent ? 'sent' : 'pending',
      hasHandwritten: false,
      hasDigital: false,
      handwrittenImage: null,
    })
  })

  return rows
}

/**
 * ¿Hay foto del anverso para la firma manuscrita? Vale la foto recién hecha, la de una
 * certificación o firma anterior y la guardada al escanear el décimo.
 */
export function hasHandwrittenPhoto(input: {
  photoFile?: File | Blob | null
  reusablePhotoPath?: string | null
  sharedPhotoPath?: string | null
}): boolean {
  return Boolean(input.photoFile || input.reusablePhotoPath || input.sharedPhotoPath)
}

export interface SignedPartiesLegalEvent {
  event_type: string
  participation_id?: string | null
  signature_b64?: string | null
  cert_serial?: string | null
}

/**
 * Quién ha firmado de alguna forma (manuscrita o certificado digital), para el escudo de la
 * pestaña Reparto: el propietario (custodia certificada o firma manuscrita de custodio) y cada
 * participación con firma vigente (una renuncia posterior anula la firma digital).
 */
export function computeSignedParties(input: {
  hasCertification: boolean
  legalEvents: SignedPartiesLegalEvent[]
  handwrittenSignatures: Array<Pick<SignatureRowHandwritten, 'signer_role' | 'participation_id'>>
}): { ownerSigned: boolean; signedShareIds: Set<string> } {
  const signedShareIds = new Set<string>()
  for (const ev of input.legalEvents) {
    if (!ev.participation_id) continue
    if (ev.event_type === 'PARTICIPATION_SIGNED' && ev.signature_b64 && ev.cert_serial) {
      signedShareIds.add(ev.participation_id)
    } else if (ev.event_type === 'PARTICIPATION_RENOUNCED') {
      signedShareIds.delete(ev.participation_id)
    }
  }
  for (const h of input.handwrittenSignatures) {
    if (h.signer_role === 'participant' && h.participation_id) signedShareIds.add(h.participation_id)
  }
  const ownerSigned =
    input.hasCertification || input.handwrittenSignatures.some((h) => h.signer_role === 'custodian')
  return { ownerSigned, signedShareIds }
}
