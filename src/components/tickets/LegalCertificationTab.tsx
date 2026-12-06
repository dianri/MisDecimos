import React, { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import type { Database } from '../../types/database.types'
import type { OwnershipShare, PendingInvite } from './OwnershipBreakdownCard'
import { CertificateSignModal } from './CertificateSignModal'
import { TicketPhotoCaptureModal } from './TicketPhotoCaptureModal'
import { ConfirmActionModal } from '../common/ConfirmActionModal'
import { USAGE_DISCLAIMER } from '../../lib/termsAndConditions'
import {
  buildRenounceParticipationConfirmConfig,
  type ConfirmDialogConfig,
} from '../../lib/confirmDialogs'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import {
  HandwrittenSignatureTab,
  type TicketHandwrittenSignatureRow,
} from './HandwrittenSignatureTab'
import type { DigitalSignatureResult } from '../../lib/digitalSignature'
import {
  evaluateCertifiedTicketLock,
  requiresDigitalSignatureForRenounce,
  computeSha256Hex,
  buildCanonicalLegalPayload,
} from '../../lib/legalCustody'
import { generateLegalCustodyPdf } from '../../lib/legalPdfGenerator'
import { extractSupabaseErrorMessage } from '../../lib/legalAuditHelper'
import { submitVerifiedSignature } from '../../services/digitalSignatureService'
import {
  evaluateHandwrittenAccordionState,
  resolveEffectiveSignerIdentity,
} from '../../lib/handwrittenCustody'
import {
  canReplaceCertificationPhoto,
  computeBlobSha256Hex,
  extractSha256FromScannedPhotoName,
} from '../../lib/scannedPhotoHelper'
import { getShareDisplayName } from '../../lib/shareDisplayHelper'
import { buildSignatureRows, type SignatureRowTone } from '../../lib/signatureRows'
import {
  buildResignBanner,
  evaluateResign,
  keepLatestHandwrittenPerSigner,
  latestSignedPercentageByShare,
} from '../../lib/sharingRules'

const SIGNATURE_BADGE_CLASSES: Record<SignatureRowTone, string> = {
  signed: 'bg-[#3A5245] text-white',
  neutral: 'bg-black/10 dark:bg-white/10 text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70',
  pending: 'bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]',
  sent: 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  renounced: 'bg-black/10 dark:bg-white/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60',
}
import {
  CERTIFY_MODAL_TITLE,
  CERTIFY_SECTION_TITLE,
  buildOwnerDeclaration,
  buildParticipantDeclaration,
  evaluateCertifyActions,
} from '../../lib/certificationTexts'
import {
  ShieldCheck,
  Lock,
  Unlock,
  Camera,
  FolderOpen,
  RefreshCw,
  FileDown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  UserCheck,
  FileSignature,
  PenLine,
  LogOut,
  Bell,
  X,
  TrendingUp,
} from 'lucide-react'

type TicketRow = Database['public']['Tables']['tickets']['Row']
export type TicketCertificationRow = Database['public']['Tables']['ticket_certifications']['Row']
export type TicketLegalEventRow = Database['public']['Tables']['ticket_legal_events']['Row']

export interface LegalCertificationTabProps {
  ticket: TicketRow
  shares: OwnershipShare[]
  pendingInvites?: PendingInvite[]
  isOwner: boolean
  userShare?: OwnershipShare
  certification: TicketCertificationRow | null
  handwrittenSignatures?: TicketHandwrittenSignatureRow[]
  legalEvents: TicketLegalEventRow[]
  autoOpenRenounce?: boolean
  onAutoOpenRenounceHandled?: () => void
  onRefresh: () => Promise<void>
  onRenounced?: (percentage: number) => void
}

export const LegalCertificationTab: React.FC<LegalCertificationTabProps> = ({
  ticket,
  shares,
  pendingInvites = [],
  isOwner,
  userShare,
  certification,
  handwrittenSignatures = [],
  legalEvents,
  autoOpenRenounce = false,
  onAutoOpenRenounceHandled,
  onRefresh,
  onRenounced,
}) => {
  const { user, profile } = useAuth()

  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [photoSha256, setPhotoSha256] = useState<string | null>(null)
  const [certPhotoSignedUrl, setCertPhotoSignedUrl] = useState<string | null>(null)
  const [scannedStoragePhotoPath, setScannedStoragePhotoPath] = useState<string | null>(null)
  const [scannedStoragePhotoSha256, setScannedStoragePhotoSha256] = useState<string | null>(null)
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false)
  const [isPhotoFullscreenOpen, setIsPhotoFullscreenOpen] = useState(false)
  const [confirmState, setConfirmState] = useState<
    (ConfirmDialogConfig & { onConfirm: () => Promise<void> }) | null
  >(null)
  const [isConfirmLoading, setIsConfirmLoading] = useState(false)

  const [zoomedSignature, setZoomedSignature] = useState<{ src: string; title: string } | null>(null)
  useModalBackHandler({
    isOpen: Boolean(zoomedSignature),
    onClose: () => setZoomedSignature(null),
    modalKey: 'handwritten_signature_zoom',
  })

  useModalBackHandler({
    isOpen: isPhotoFullscreenOpen,
    onClose: () => setIsPhotoFullscreenOpen(false),
    modalKey: 'ticket_photo_fullscreen',
  })
  const galleryInputRef = useRef<HTMLInputElement | null>(null)

  const [signModalMode, setSignModalMode] = useState<
    'custody' | 'participant_sign' | 'participant_renounce' | null
  >(null)
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isHandwrittenOpen, setIsHandwrittenOpen] = useState(false)
  const [isRequestingOwnerSign, setIsRequestingOwnerSign] = useState(false)
  const [ownerSignRequestSent, setOwnerSignRequestSent] = useState(false)

  const handleManualRefresh = async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      await onRefresh()
    } finally {
      setIsRefreshing(false)
    }
  }
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  )

  const acceptedThirdPartyCount = useMemo(
    () => shares.filter((s) => s.role === 'PARTICIPANTE' && s.status === 'ACEPTADA').length,
    [shares]
  )

  const lockState = useMemo(
    () =>
      evaluateCertifiedTicketLock({
        isCertified: Boolean(certification),
        acceptedThirdPartyCount,
      }),
    [certification, acceptedThirdPartyCount]
  )

  const dbPhotoPath =
    certification?.photo_path ||
    handwrittenSignatures.find((h) => h.photo_path)?.photo_path ||
    null
  const existingPhotoPath = dbPhotoPath || scannedStoragePhotoPath || null
  const sharedPhotoSha256 =
    photoSha256 ||
    certification?.photo_sha256 ||
    handwrittenSignatures.find((h) => h.photo_sha256)?.photo_sha256 ||
    scannedStoragePhotoSha256 ||
    null
  const sharedPhotoUrl = photoPreviewUrl || certPhotoSignedUrl
  const hasCapturedPhoto = Boolean(sharedPhotoUrl)

  // Buscar foto precargada del escáner en Storage si aún no hay registro en certificación ni manuscrita
  useEffect(() => {
    let active = true
    if (dbPhotoPath) {
      setScannedStoragePhotoPath(null)
      setScannedStoragePhotoSha256(null)
      return
    }

    const folderPath = `${ticket.owner_id}/${ticket.id}`
    supabase.storage
      .from('ticket-certifications')
      .list(folderPath, { limit: 20, sortBy: { column: 'created_at', order: 'desc' } })
      .then(async ({ data }) => {
        if (!active || !data || data.length === 0) return
        const scanFile = data.find((f) => f.name.startsWith('anverso-scan-'))
        if (!scanFile) return

        const fullPath = `${folderPath}/${scanFile.name}`
        let sha = extractSha256FromScannedPhotoName(scanFile.name)
        if (!sha) {
          const { data: downloaded } = await supabase.storage
            .from('ticket-certifications')
            .download(fullPath)
          if (downloaded) {
            sha = await computeBlobSha256Hex(downloaded)
          }
        }
        if (active) {
          setScannedStoragePhotoPath(fullPath)
          setScannedStoragePhotoSha256(sha)
        }
      })
      .catch(() => {
        if (active) {
          setScannedStoragePhotoPath(null)
          setScannedStoragePhotoSha256(null)
        }
      })

    return () => {
      active = false
    }
  }, [dbPhotoPath, ticket.owner_id, ticket.id])

  // Cargar URL firmada de la foto del anverso si ya existe en certificación o firma manuscrita
  useEffect(() => {
    let active = true
    if (!existingPhotoPath) {
      setCertPhotoSignedUrl(null)
      return
    }

    supabase.storage
      .from('ticket-certifications')
      .createSignedUrl(existingPhotoPath, 3600)
      .then(({ data }) => {
        if (active && data?.signedUrl) {
          setCertPhotoSignedUrl(data.signedUrl)
        }
      })
      .catch(() => {
        if (active) setCertPhotoSignedUrl(null)
      })

    return () => {
      active = false
    }
  }, [existingPhotoPath])

  // Limpiar ObjectURL local
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    }
  }, [photoPreviewUrl])

  // Abrir automáticamente modal de firma de renuncia si viene desde Reparto, swipe o Notificaciones
  useEffect(() => {
    if (autoOpenRenounce && !isOwner && userShare && userShare.status === 'ACEPTADA') {
      setSignModalMode('participant_renounce')
      onAutoOpenRenounceHandled?.()
    }
  }, [autoOpenRenounce, isOwner, userShare, onAutoOpenRenounceHandled])

  const handlePhotoSelected = async (file: File | null) => {
    if (!file) return
    setFeedback(null)
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    setPhotoFile(file)
    setPhotoPreviewUrl(URL.createObjectURL(file))
    const buf = await file.arrayBuffer()
    const hash = await computeSha256Hex(buf)
    setPhotoSha256(hash)
  }

  // Mapa de firmas digitales activas estrictamente por participation_id
  const participantSignatureByShareId = useMemo(() => {
    const map = new Map<string, TicketLegalEventRow>()
    for (const ev of legalEvents) {
      if (!ev.participation_id) continue
      if (
        ev.event_type === 'PARTICIPATION_SIGNED' &&
        Boolean(ev.signature_b64) &&
        Boolean(ev.cert_serial)
      ) {
        map.set(ev.participation_id, ev)
      } else if (ev.event_type === 'PARTICIPATION_RENOUNCED') {
        map.delete(ev.participation_id)
      }
    }
    return map
  }, [legalEvents])

  const hasCurrentUserSigned = Boolean(
    userShare?.id && participantSignatureByShareId.has(userShare.id)
  )

  // v1.35.0: historial de firmas manuscritas; el acuerdo y el PDF muestran la más reciente
  const latestHandwritten = useMemo(
    () => keepLatestHandwrittenPerSigner(handwrittenSignatures),
    [handwrittenSignatures]
  )

  // v1.35.0: participaciones firmadas que han mejorado desde la última firma
  const signedPctByShareId = useMemo(() => latestSignedPercentageByShare(legalEvents), [legalEvents])
  const resignShareIds = useMemo(() => {
    const ids = new Set<string>()
    for (const s of shares) {
      if (s.role !== 'PARTICIPANTE' || String(s.status).toUpperCase() !== 'ACEPTADA') continue
      if (evaluateResign(s.percentage, signedPctByShareId.get(s.id)).needsResign) ids.add(s.id)
    }
    return ids
  }, [shares, signedPctByShareId])
  const userResign =
    !isOwner && userShare
      ? evaluateResign(userShare.percentage, signedPctByShareId.get(userShare.id))
      : null
  const userNeedsResign = Boolean(userResign?.needsResign) && String(userShare?.status).toUpperCase() === 'ACEPTADA'

  const handwrittenAccordionState = useMemo(
    () =>
      evaluateHandwrittenAccordionState({
        isOwner,
        currentUserId: user?.id,
        activeUserShareId: userShare?.id,
        activeUserShareStatus: userShare?.status,
        shares,
        legalEvents,
      }),
    [isOwner, user?.id, userShare?.id, userShare?.status, shares, legalEvents]
  )

  // Sección unificada «Certificar»: qué ha firmado cada uno y qué opciones se muestran
  const ownerHandwrittenSigned =
    handwrittenSignatures.some((h) => h.signer_role === 'custodian') ||
    legalEvents.some((ev) => ev.event_type === 'HANDWRITTEN_CUSTODY_SIGNED')
  const currentUserHandwrittenSigned = isOwner
    ? ownerHandwrittenSigned
    : handwrittenAccordionState.hasCurrentUserHandwrittenSigned
  const currentUserDigitallySigned = isOwner ? Boolean(certification) : hasCurrentUserSigned
  const currentUserHasSigned = currentUserHandwrittenSigned || currentUserDigitallySigned
  // Con la participación mejorada, se vuelven a ofrecer los dos métodos de firma
  const canSignAgainHandwritten = currentUserHandwrittenSigned && !userNeedsResign
  const canSignAgainDigital = currentUserDigitallySigned && !userNeedsResign
  const hasPhotoForSigning = isOwner
    ? Boolean(sharedPhotoSha256 && (photoFile || existingPhotoPath))
    : Boolean(hasCapturedPhoto || existingPhotoPath)
  const certifyActions = evaluateCertifyActions({
    isOwner,
    hasPhoto: hasPhotoForSigning,
    ownerDigitallySigned: Boolean(certification),
    ownerHandwrittenSigned,
    currentUserDigitallySigned: canSignAgainDigital,
    currentUserHandwrittenSigned: canSignAgainHandwritten,
    userShareStatus: userShare?.status,
  })
  const certifyDeclaration = isOwner
    ? buildOwnerDeclaration(ticket)
    : buildParticipantDeclaration(ticket, userShare?.percentage)

  const participantShares = useMemo(
    () =>
      shares.filter((s) => {
        const st = String(s.status || '').trim().toUpperCase()
        if (
          st === 'CANCELADA' ||
          st === 'RECHAZADA' ||
          st === 'CANCELLED' ||
          st === 'REJECTED' ||
          st === 'DECLINED'
        ) {
          return false
        }
        return s.role === 'PARTICIPANTE' || s.user_id !== ticket.owner_id
      }),
    [shares, ticket.owner_id]
  )

  const activePendingInvites = useMemo(
    () => pendingInvites.filter((inv) => inv.status === 'PENDIENTE'),
    [pendingInvites]
  )

  const signatureRows = useMemo(
    () =>
      buildSignatureRows({
        ownerShare: shares.find((s) => s.role === 'PROPIETARIO') || null,
        ownerFallbackName: isOwner ? profile?.display_name || null : null,
        participantShares,
        pendingInvites: activePendingInvites,
        certification,
        handwrittenSignatures: latestHandwritten,
        digitalByShareId: participantSignatureByShareId,
        resignShareIds,
      }),
    [
      shares,
      isOwner,
      profile?.display_name,
      participantShares,
      activePendingInvites,
      certification,
      latestHandwritten,
      participantSignatureByShareId,
      resignShareIds,
    ]
  )

  const canonicalPayload = useMemo(() => {
    const nowIso = new Date().toISOString()
    if (signModalMode === 'custody') {
      return buildCanonicalLegalPayload({
        eventType: 'CUSTODY_CERTIFIED',
        ticketId: ticket.id,
        ticketNumber: ticket.number,
        drawDate: ticket.draw_date,
        drawName: ticket.draw_name,
        serie: ticket.serie,
        fraccion: ticket.fraccion,
        ticketPrice: ticket.ticket_price,
        photoSha256: sharedPhotoSha256,
        actorUserId: user?.id || '',
        sharePercentage: 100,
        timestampIso: nowIso,
      })
    }
    if (signModalMode === 'participant_renounce') {
      return buildCanonicalLegalPayload({
        eventType: 'PARTICIPATION_RENOUNCED',
        ticketId: ticket.id,
        ticketNumber: ticket.number,
        drawDate: ticket.draw_date,
        drawName: ticket.draw_name,
        serie: ticket.serie,
        fraccion: ticket.fraccion,
        ticketPrice: ticket.ticket_price,
        photoSha256: certification?.photo_sha256 || null,
        actorUserId: user?.id || '',
        sharePercentage: userShare ? Number(userShare.percentage) : null,
        timestampIso: nowIso,
      })
    }
    return buildCanonicalLegalPayload({
      eventType: 'PARTICIPATION_SIGNED',
      ticketId: ticket.id,
      ticketNumber: ticket.number,
      drawDate: ticket.draw_date,
      drawName: ticket.draw_name,
      serie: ticket.serie,
      fraccion: ticket.fraccion,
      ticketPrice: ticket.ticket_price,
      photoSha256: certification?.photo_sha256 || null,
      actorUserId: user?.id || '',
      sharePercentage: userShare ? Number(userShare.percentage) : null,
      timestampIso: nowIso,
    })
  }, [signModalMode, ticket, sharedPhotoSha256, certification?.photo_sha256, user?.id, userShare])

  const handleCertifyCustody = async (sig: DigitalSignatureResult) => {
    if (!user?.id || !sharedPhotoSha256 || (!photoFile && !existingPhotoPath)) {
      throw new Error('Debes adjuntar la foto del décimo antes de firmar.')
    }

    let finalStoragePath = existingPhotoPath
    if (photoFile) {
      const ext = photoFile.name.split('.').pop()?.toLowerCase() || 'jpg'
      const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? ext : 'jpg'
      const storagePath = `${user.id}/${ticket.id}/anverso-${Date.now()}.${safeExt}`

      const { error: uploadErr } = await supabase.storage
        .from('ticket-certifications')
        .upload(storagePath, photoFile, {
          contentType: photoFile.type || 'image/jpeg',
          upsert: false,
        })

      if (uploadErr) {
        throw new Error(`No se pudo subir la imagen del anverso: ${uploadErr.message}`)
      }
      finalStoragePath = storagePath
    }

    // El servidor verifica la firma y el certificado y guarda la certificación (verify-signature)
    let verificationCode: string
    try {
      const res = await submitVerifiedSignature({
        eventType: 'CUSTODY_CERTIFIED',
        ticketId: ticket.id,
        sig,
        photoPath: finalStoragePath!,
        photoSha256: sharedPhotoSha256,
      })
      verificationCode = res.verification_code || ''
    } catch (err) {
      if (photoFile && finalStoragePath) {
        await supabase.storage.from('ticket-certifications').remove([finalStoragePath])
      }
      throw err
    }

    // Notificar de forma no bloqueante a todos los partícipes activos (RPC en servidor)
    try {
      const { error: notifRpcErr } = await supabase.rpc('notify_custody_signed', {
        p_ticket_id: ticket.id,
        p_method: 'digital',
        p_verification_code: verificationCode,
      })
      if (notifRpcErr) throw notifRpcErr
    } catch (notifErr) {
      console.warn('No se pudieron enviar las notificaciones de certificación digital:', notifErr)
    }

    setFeedback({
      type: 'success',
      text: `Acuerdo firmado correctamente (${verificationCode}).`,
    })
    await onRefresh()
  }

  const handleParticipantSign = async (sig: DigitalSignatureResult) => {
    if (!user?.id || !userShare) return

    const res = await submitVerifiedSignature({
      eventType: 'PARTICIPATION_SIGNED',
      ticketId: ticket.id,
      participationId: userShare.id,
      sig,
    })

    setFeedback({
      type: 'success',
      text: `Participación firmada digitalmente (${res.identity?.nif || sig.identity.nif}).`,
    })
    await onRefresh()
  }

  const executeRenounce = async (sig?: DigitalSignatureResult) => {
    if (!user?.id || !userShare) return
    const pct = Number(userShare.percentage)
    const amount = (Number(ticket.ticket_price || 20) * pct) / 100

    setIsProcessing(true)
    setFeedback(null)
    try {
      const payloadHash =
        sig?.payloadSha256 ||
        (await computeSha256Hex(
          buildCanonicalLegalPayload({
            eventType: 'PARTICIPATION_RENOUNCED',
            ticketId: ticket.id,
            ticketNumber: ticket.number,
            drawDate: ticket.draw_date,
            drawName: ticket.draw_name,
            serie: ticket.serie,
            fraccion: ticket.fraccion,
            ticketPrice: ticket.ticket_price,
            photoSha256: certification?.photo_sha256 || null,
            actorUserId: user.id,
            sharePercentage: pct,
            timestampIso: new Date().toISOString(),
          })
        ))

      // Renuncia sin certificado (la firmada la registra el servidor en verify-signature)
      const insertRenounceEvent = async () => {
        const { error: insertErr } = await supabase.from('ticket_legal_events').insert({
          ticket_id: ticket.id,
          participation_id: userShare.id,
          actor_user_id: user.id,
          event_type: 'PARTICIPATION_RENOUNCED',
          actor_name:
            profile?.display_name ||
            user.email?.split('@')[0] ||
            'Partícipe',
          payload_sha256: payloadHash,
          share_percentage: pct,
          share_amount: amount,
        })
        if (insertErr) throw insertErr
      }

      if (sig) {
        // Renuncia firmada: el servidor verifica la firma y registra el evento antes del RPC,
        // para que el trigger BEFORE UPDATE (guard_signed_participation_renounce) lo encuentre.
        await submitVerifiedSignature({
          eventType: 'PARTICIPATION_RENOUNCED',
          ticketId: ticket.id,
          participationId: userShare.id,
          sig,
        })
        const { error: rpcErr } = await supabase.rpc('renounce_own_participation', {
          p_share_id: userShare.id,
        })
        if (rpcErr) throw rpcErr
      } else {
        const { error: rpcErr } = await supabase.rpc('renounce_own_participation', {
          p_share_id: userShare.id,
        })
        if (rpcErr) throw rpcErr
        await insertRenounceEvent()
      }

      onRenounced?.(pct)
      await onRefresh()
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: extractSupabaseErrorMessage(err, 'No se pudo completar la renuncia.'),
      })
    } finally {
      setIsProcessing(false)
    }
  }

  const handleRequestOwnerSign = async () => {
    if (!user?.id || isOwner || isRequestingOwnerSign || ownerSignRequestSent) return
    setIsRequestingOwnerSign(true)
    setFeedback(null)
    try {
      // El servidor valida la participación, construye el texto y evita duplicados
      const { error } = await supabase.rpc('request_custody_signature', {
        p_ticket_id: ticket.id,
      })
      if (error) throw error
      setOwnerSignRequestSent(true)
      setFeedback({
        type: 'success',
        text: 'Solicitud de firma enviada al propietario del décimo.',
      })
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: extractSupabaseErrorMessage(err, 'No se pudo enviar la solicitud al propietario.'),
      })
    } finally {
      setIsRequestingOwnerSign(false)
    }
  }

  const handleRenounceClick = async () => {
    if (!userShare) return
    if (requiresDigitalSignatureForRenounce(hasCurrentUserSigned)) {
      setSignModalMode('participant_renounce')
      return
    }
    setConfirmState({
      ...buildRenounceParticipationConfirmConfig(userShare.percentage, ticket.number, true),
      onConfirm: async () => {
        await executeRenounce()
      },
    })
  }

  const handleDownloadPdf = async () => {
    if (!certification && latestHandwritten.length === 0) return
    setIsDownloadingPdf(true)
    setFeedback(null)
    try {
      let photoBytes: Uint8Array | null = null
      let photoMimeType: string | null = null

      const photoPath =
        certification?.photo_path ||
        latestHandwritten.find((h) => h.photo_path)?.photo_path ||
        null

      if (photoPath) {
        const { data: blobData } = await supabase.storage
          .from('ticket-certifications')
          .download(photoPath)
        if (blobData) {
          photoMimeType = blobData.type
          photoBytes = new Uint8Array(await blobData.arrayBuffer())
        }
      }

      const ownerShare = shares.find((s) => s.role === 'PROPIETARIO' || s.user_id === ticket.owner_id)
      const custodianAppName =
        ownerShare?.profiles?.display_name ||
        ownerShare?.profiles?.email?.split('@')[0] ||
        null

      const fallbackPhotoSha =
        certification?.photo_sha256 ||
        latestHandwritten.find((h) => h.photo_sha256)?.photo_sha256 ||
        null
      const verificationCode =
        certification?.verification_code || latestHandwritten[0]?.verification_code || 'LEGAL'

      const pdfBytes = await generateLegalCustodyPdf({
        ticket: {
          id: ticket.id,
          number: ticket.number,
          serie: ticket.serie,
          fraccion: ticket.fraccion,
          draw_name: ticket.draw_name,
          draw_date: ticket.draw_date,
          ticket_price: ticket.ticket_price,
          decimo_count: ticket.decimo_count,
        },
        certification: certification
          ? {
              ...certification,
              custodian_app_name: custodianAppName,
            }
          : null,
        verification_code: verificationCode,
        photo_sha256: fallbackPhotoSha,
        photoBytes,
        photoMimeType,
        participants: [
          ...shares
            .filter((s) => {
              const st = String(s.status || '').trim().toUpperCase()
              return st !== 'CANCELADA' && st !== 'RECHAZADA' && st !== 'CANCELLED' && st !== 'REJECTED' && st !== 'DECLINED'
            })
            .map((s, idx) => {
              const isRenounced = s.status === 'RENUNCIADA'
              const pct = isRenounced ? 0 : Number(s.percentage)
              const amountEuros = isRenounced ? 0 : (Number(ticket.ticket_price || 20) * pct) / 100
              const sigEv = participantSignatureByShareId.get(s.id)
              const hwEv =
                s.role === 'PROPIETARIO'
                  ? latestHandwritten.find((h) => h.signer_role === 'custodian')
                  : latestHandwritten.find((h) => h.participation_id === s.id)
              const appName =
                s.role === 'PROPIETARIO'
                  ? s.profiles?.display_name ||
                    s.profiles?.email?.split('@')[0] ||
                    certification?.custodian_name ||
                    'Depositario'
                  : getShareDisplayName(s, idx)

              // Precedencia absoluta del certificado digital sobre la firma manuscrita
              const isOwnerRow = s.role === 'PROPIETARIO'
              const legalName =
                isOwnerRow && certification
                  ? certification.custodian_name
                  : sigEv?.actor_name || hwEv?.full_name || null
              const signedNif =
                isOwnerRow && certification
                  ? certification.custodian_nif
                  : sigEv?.actor_nif || hwEv?.nif || null
              const certMethod =
                isOwnerRow && certification
                  ? certification.cert_method
                  : sigEv?.cert_method || (hwEv ? 'handwritten' : null)

              return {
                name: appName,
                appName,
                legalName,
                percentage: pct,
                amountEuros,
                status: s.status,
                isOwner: isOwnerRow,
                signedNif,
                certIssuer: sigEv?.cert_issuer || null,
                certSerial: sigEv?.cert_serial || null,
                certMethod,
                signedAt: sigEv?.created_at || hwEv?.signed_at || null,
              }
            }),
          ...activePendingInvites.map((inv, idx) => {
            const pct = Number(inv.percentage)
            const displayName = getShareDisplayName(inv, participantShares.length + idx)
            return {
              name: displayName,
              appName: displayName,
              legalName: null,
              percentage: pct,
              amountEuros: (Number(ticket.ticket_price || 20) * pct) / 100,
              status: 'PENDIENTE',
              isOwner: false,
              signedNif: null,
              certIssuer: null,
              certSerial: null,
              certMethod: null,
              signedAt: null,
            }
          }),
        ],
        events: legalEvents.map((ev) => {
          let signaturePngBase64: string | null = null
          if (ev.event_type === 'HANDWRITTEN_CUSTODY_SIGNED') {
            signaturePngBase64 =
              latestHandwritten.find((h) => h.signer_role === 'custodian')?.signature_image_b64 ||
              null
          } else if (ev.event_type === 'HANDWRITTEN_PARTICIPATION_SIGNED') {
            signaturePngBase64 =
              latestHandwritten.find(
                (h) =>
                  (ev.participation_id && h.participation_id === ev.participation_id) ||
                  (h.signer_role === 'participant' && h.signer_user_id === ev.actor_user_id)
              )?.signature_image_b64 || null
          }
          return {
            ...ev,
            signaturePngBase64,
          }
        }),
        handwrittenSigners: latestHandwritten.map((hw) => {
          const share =
            hw.signer_role === 'custodian'
              ? shares.find((s) => s.role === 'PROPIETARIO')
              : shares.find((s) => s.id === hw.participation_id) ||
                shares.find((s) => s.user_id === hw.signer_user_id && s.role === 'PARTICIPANTE')
          const pct = Number(share?.percentage ?? (hw.signer_role === 'custodian' ? 100 : 0))
          const effective = resolveEffectiveSignerIdentity({
            signerRole: hw.signer_role,
            participationId: hw.participation_id,
            handwrittenFullName: hw.full_name,
            handwrittenNif: hw.nif,
            certification,
            legalEvents,
          })
          return {
            role: hw.signer_role as 'custodian' | 'participant',
            fullName: effective.fullName,
            nif: effective.nif,
            phone: hw.phone,
            percentage: pct,
            amountEuros: (Number(ticket.ticket_price || 20) * pct) / 100,
            status: share?.status || 'ACEPTADA',
            signaturePngBase64: hw.signature_image_b64,
            signatureSha256: hw.signature_sha256,
            signedAt: hw.signed_at,
            userAgent: hw.user_agent,
          }
        }),
      })

      const pdfBuffer = new Uint8Array(pdfBytes.byteLength)
      pdfBuffer.set(pdfBytes)
      const blob = new Blob([pdfBuffer.buffer], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = certification
        ? `MisDecimos_Acuerdo_${ticket.number}_${verificationCode}.pdf`
        : `MisDecimos_DocumentoLegal_${ticket.number}_${verificationCode}.pdf`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo generar el documento PDF.',
      })
    } finally {
      setIsDownloadingPdf(false)
    }
  }

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl text-xs font-medium flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#3A5245] text-white'
              : 'bg-[#D04848] text-white'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#C5A880] mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Input oculto para galería/archivo (sin capture), compartido por la sección de foto */}
      {isOwner && (
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0] || null
            e.target.value = ''
            handlePhotoSelected(file)
          }}
          className="hidden"
        />
      )}

      {/* SECCIÓN 1 — Foto del décimo (necesaria para firmar; solo la sube el propietario) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9] flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Foto del décimo
              </h3>
            </div>
          </div>
        </div>

        {hasCapturedPhoto && sharedPhotoUrl ? (
          <>
            <button
              type="button"
              onClick={() => setIsPhotoFullscreenOpen(true)}
              aria-label="Ver fotografía del anverso a pantalla completa"
              className="w-full block rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-black/[0.02] cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A880]"
            >
              <img
                src={sharedPhotoUrl}
                alt="Anverso del décimo"
                className="w-full h-auto max-h-72 object-contain rounded-xl"
              />
            </button>
            {canReplaceCertificationPhoto({
              isDigitallyCertified: Boolean(certification),
              isOwner,
            }) && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsCameraModalOpen(true)}
                  className="py-2 px-3 rounded-xl bg-[#1D1D1F]/[0.06] dark:bg-[#F5F5F7]/[0.08] hover:bg-[#1D1D1F]/[0.10] text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>Repetir foto</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="py-2 px-3 rounded-xl bg-[#FCF9F3] dark:bg-[#262017] hover:bg-[#C5A880]/15 border border-[#C5A880]/50 text-xs font-semibold text-[#73562E] dark:text-[#E5CFA9] flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span>Elegir otro archivo</span>
                </button>
              </div>
            )}
          </>
        ) : isOwner ? (
          <div className="space-y-2">
            <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 leading-relaxed">
              Fotografía la cara frontal, donde aparecen el número, la serie y la fracción. Es necesaria para firmar.
            </p>
            <button
              type="button"
              onClick={() => setIsCameraModalOpen(true)}
              aria-label="Adjuntar o capturar la foto del anverso del décimo (cara frontal donde se ve el número)"
              className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border border-dashed border-[#C5A880]/70 bg-[#FCF9F3] dark:bg-[#262017] hover:bg-[#C5A880]/15 active:scale-[0.98] transition cursor-pointer text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
            >
              <Camera className="w-4 h-4 text-[#C5A880] shrink-0" />
              <span>Adjuntar o capturar foto</span>
            </button>
          </div>
        ) : (
          <p className="text-xs text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
            El propietario aún no ha subido la foto del décimo.
          </p>
        )}
      </div>

      {/* SECCIÓN 2 — Certificar (declaración común + firma manuscrita o certificado digital) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#3A5245] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#C5A880]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                {CERTIFY_SECTION_TITLE}
              </h3>
              {certification && (
                <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 break-words">
                  Verificación: {certification.verification_code}
                </p>
              )}
            </div>
          </div>
          {userNeedsResign ? (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#C5A880] text-[#1D1D1F] shrink-0">
              Volver a firmar
            </span>
          ) : currentUserHasSigned ? (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#3A5245] text-white shrink-0">
              Firmado por ti
            </span>
          ) : (
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#1D1D1F]/[0.06] dark:bg-[#F5F5F7]/[0.08] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65 shrink-0">
              Opcional
            </span>
          )}
        </div>

        {/* v1.35.0: la participación ha mejorado desde la última firma */}
        {userNeedsResign && userResign?.signedPercentage != null && (
          <div className="p-3.5 rounded-2xl bg-[#C5A880]/15 border border-[#C5A880]/50 space-y-2.5">
            <p className="text-xs font-semibold text-[#73562E] dark:text-[#E5CFA9] leading-relaxed flex items-start gap-2">
              <TrendingUp className="w-4 h-4 shrink-0 mt-px" />
              <span>{buildResignBanner(userResign.signedPercentage, userResign.currentPercentage)}</span>
            </p>
            {!isHandwrittenOpen && (
              <button
                type="button"
                onClick={() => setIsHandwrittenOpen(true)}
                disabled={!certifyActions.canSignHandwritten}
                className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <PenLine className="w-4 h-4 shrink-0" />
                <span>Volver a firmar</span>
              </button>
            )}
          </div>
        )}

        {/* Declaración firmada: solo se muestra cuando el usuario ya ha firmado de algún modo */}
        {currentUserHasSigned && (isOwner || userShare) && (
          <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[11px] text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 leading-relaxed">
            {certifyDeclaration}
          </div>
        )}

        {/* Certificado digital del propietario ya registrado */}
        {certification && (
          <div className="space-y-2">
            <div className="p-3.5 rounded-2xl bg-[#FCF9F3] dark:bg-[#262017] border border-[#C5A880]/45 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7] min-w-0">
                  {certification.custodian_name} · NIF {certification.custodian_nif}
                </p>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                    lockState.isLocked
                      ? 'bg-[#3A5245] text-white'
                      : 'bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]'
                  }`}
                >
                  {lockState.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{lockState.isLocked ? 'Bloqueado' : 'Editable'}</span>
                </span>
              </div>
              <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
                Certificado digital del propietario · Emisor: {certification.cert_issuer} · Serie:{' '}
                {certification.cert_serial}
              </p>
              <p className="text-[11px] font-mono text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65 break-all">
                SHA-256 anverso: {certification.photo_sha256}
              </p>
            </div>
            <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 leading-relaxed">
              <strong>{lockState.statusLabel}:</strong> {lockState.statusDescription}
            </p>
          </div>
        )}

        {/* Partícipe: el propietario aún no ha firmado */}
        {certifyActions.needsOwnerSignature && (
          <div className="space-y-3">
            <p className="text-xs text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
              {certifyActions.disabledReason}
            </p>
            <button
              type="button"
              onClick={handleRequestOwnerSign}
              disabled={isRequestingOwnerSign || ownerSignRequestSent}
              className={`w-full py-3 px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                ownerSignRequestSent
                  ? 'bg-[#3A5245]/12 text-[#3A5245] dark:text-[#A8CEB9] border border-[#3A5245]/25 cursor-default'
                  : 'bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] disabled:opacity-50'
              }`}
            >
              {isRequestingOwnerSign ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : ownerSignRequestSent ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Bell className="w-4 h-4" />
              )}
              <span>
                {ownerSignRequestSent
                  ? 'Solicitud enviada al propietario'
                  : 'Solicitar que el propietario lo firme'}
              </span>
            </button>
          </div>
        )}

        {/* Opciones de firma: manuscrita o certificado digital */}
        {certifyActions.showSignOptions && (
          <div className="space-y-2.5">
            {certifyActions.disabledReason && (
              <div className="p-3 rounded-2xl bg-[#C5A880]/12 border border-[#C5A880]/40 text-[11px] font-medium text-[#73562E] dark:text-[#E5CFA9] flex items-start gap-2">
                <Camera className="w-4 h-4 shrink-0 mt-px" />
                <span className="flex-1">{certifyActions.disabledReason}</span>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setIsCameraModalOpen(true)}
                    className="shrink-0 font-bold underline underline-offset-2 cursor-pointer"
                  >
                    Añadir foto
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 items-start">
              {!canSignAgainDigital && (
                <button
                  type="button"
                  onClick={() => {
                    setIsHandwrittenOpen(false)
                    setSignModalMode(isOwner ? 'custody' : 'participant_sign')
                  }}
                  disabled={!certifyActions.canSignDigital || isProcessing}
                  className="w-full min-h-[44px] py-2.5 px-3 rounded-2xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <FileSignature className="w-4 h-4 shrink-0" />
                  <span>Certificado digital</span>
                </button>
              )}
              {!canSignAgainHandwritten && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    onClick={() => setIsHandwrittenOpen((prev) => !prev)}
                    disabled={!certifyActions.canSignHandwritten}
                    aria-expanded={isHandwrittenOpen}
                    className={`w-full min-h-[44px] py-2.5 px-3 rounded-2xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                      isHandwrittenOpen
                        ? 'bg-[#1D1D1F] dark:bg-[#F5F5F7] text-[#F5F5F7] dark:text-[#1D1D1F]'
                        : 'bg-[#F5F5F7] dark:bg-[#2C2C2E] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <PenLine className="w-4 h-4 shrink-0" />
                    <span>Firma táctil</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Formulario de firma manuscrita */}
        {isHandwrittenOpen && (
          <HandwrittenSignatureTab
            ticket={ticket}
            shares={shares}
            isOwner={isOwner}
            userShare={userShare}
            certification={certification}
            handwrittenSignatures={handwrittenSignatures}
            legalEvents={legalEvents}
            showForm={isHandwrittenOpen && certifyActions.canSignHandwritten}
            allowResign={userNeedsResign}
            sharedPhotoFile={photoFile}
            sharedPhotoPath={existingPhotoPath}
            sharedPhotoSha256={sharedPhotoSha256}
            hasSharedPhoto={hasCapturedPhoto}
            onSharedPhotoSelected={handlePhotoSelected}
            onRefresh={onRefresh}
            onRenounced={onRenounced}
          />
        )}

        {/* Firmas: propietario, partícipes e invitaciones con sus firmas (v1.21.0) */}
        <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#C5A880]" />
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Firmas ({signatureRows.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="p-1.5 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition active:scale-95 cursor-pointer"
              title="Actualizar firmas"
              aria-label="Actualizar firmas"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-[#C5A880]' : ''}`} />
            </button>
          </div>

          <div className="space-y-2">
            {signatureRows.map((row) => (
              <div
                key={row.key}
                className="p-3 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {row.title} ({row.percentage}%)
                  </p>
                  <p className="text-[11px] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65 break-words">
                    {row.detail}
                  </p>
                  {(row.hasHandwritten || row.hasDigital) && (
                    <div className="flex flex-wrap gap-1">
                      {row.hasHandwritten && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]">
                          <PenLine className="w-3 h-3 shrink-0" />
                          Manuscrita
                        </span>
                      )}
                      {row.hasDigital && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#3A5245]/15 text-[#2B3F34] dark:bg-[#3A5245]/35 dark:text-[#A8CEB9]">
                          <ShieldCheck className="w-3 h-3 shrink-0" />
                          Certificado
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${SIGNATURE_BADGE_CLASSES[row.badgeTone]}`}
                  >
                    {row.badgeLabel}
                  </span>
                  {row.handwrittenImage && (
                    <button
                      type="button"
                      onClick={() =>
                        setZoomedSignature({ src: row.handwrittenImage!, title: row.title })
                      }
                      aria-label={`Ver la firma táctil de ${row.title}`}
                      className="cursor-pointer"
                    >
                      <img
                        src={row.handwrittenImage}
                        alt={`Firma de ${row.title}`}
                        className="h-10 w-24 object-contain rounded-lg bg-white border border-black/10"
                      />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Renuncia del partícipe (aparte de «Certificar»): con certificado si firmó digitalmente */}
          {!isOwner && userShare && userShare.status === 'ACEPTADA' && (
            <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={handleRenounceClick}
                disabled={isProcessing}
                className="w-full py-2.5 px-4 rounded-2xl bg-[#D04848]/10 hover:bg-[#D04848]/20 text-[#D04848] border border-[#D04848]/25 text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {isProcessing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogOut className="w-4 h-4" />
                )}
                <span>{hasCurrentUserSigned ? 'Renunciar con certificado digital' : 'Renunciar a participación'}</span>
              </button>
            </div>
          )}
        </div>

        {(certification || handwrittenSignatures.length > 0) && (
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isDownloadingPdf}
            className="w-full py-3 px-4 rounded-2xl bg-[#3A5245] hover:bg-[#2F4338] text-white text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
          >
            {isDownloadingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileDown className="w-4 h-4 text-[#C5A880]" />
            )}
            <span>
              {isDownloadingPdf ? 'Generando PDF...' : 'Descargar documento del acuerdo (PDF)'}
            </span>
          </button>
        )}

        <p className="text-[10.5px] leading-snug text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
          {USAGE_DISCLAIMER}
        </p>
      </div>

      {/* Visor de cámara en vivo para fotografiar el anverso del décimo */}
      <TicketPhotoCaptureModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        onPhotoCaptured={(file) => handlePhotoSelected(file)}
        onPickFromGallery={() => galleryInputRef.current?.click()}
      />

      {/* Modal de inspección a pantalla completa de la foto del anverso */}
      {isPhotoFullscreenOpen && sharedPhotoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fotografía del anverso del décimo a pantalla completa"
          onClick={() => setIsPhotoFullscreenOpen(false)}
          className="fixed inset-0 z-[70] bg-black/95 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setIsPhotoFullscreenOpen(false)}
            aria-label="Cerrar vista completa"
            className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={sharedPhotoUrl}
            alt="Anverso del décimo a pantalla completa"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </div>
      )}

      {/* Firma táctil ampliada */}
      {zoomedSignature && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Firma táctil de ${zoomedSignature.title}`}
          onClick={() => setZoomedSignature(null)}
          className="fixed inset-0 z-[70] bg-black/85 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setZoomedSignature(null)}
            aria-label="Cerrar firma"
            className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl p-4 space-y-2"
          >
            <p className="text-xs font-semibold text-[#1D1D1F]">{zoomedSignature.title}</p>
            <img
              src={zoomedSignature.src}
              alt={`Firma de ${zoomedSignature.title}`}
              className="w-full h-48 object-contain"
            />
          </div>
        </div>
      )}

      {/* Modal unificado de firma digital */}
      <CertificateSignModal
        isOpen={signModalMode !== null}
        onClose={() => setSignModalMode(null)}
        title={
          signModalMode === 'custody'
            ? CERTIFY_MODAL_TITLE
            : signModalMode === 'participant_renounce'
            ? 'Firmar renuncia de participación'
            : 'Firmar participación con certificado'
        }
        legalStatement={
          signModalMode === 'custody'
            ? buildOwnerDeclaration(ticket)
            : signModalMode === 'participant_renounce'
            ? `Declaro mi renuncia voluntaria e irrevocable a la participación del ${userShare?.percentage || 0}% sobre el décimo nº ${ticket.number}, reintegrando dicha cuota al propietario.`
            : buildParticipantDeclaration(ticket, userShare?.percentage)
        }
        canonicalPayload={canonicalPayload}
        onSigned={async (sig) => {
          if (signModalMode === 'custody') {
            await handleCertifyCustody(sig)
          } else if (signModalMode === 'participant_renounce') {
            await executeRenounce(sig)
          } else {
            await handleParticipantSign(sig)
          }
        }}
      />

      <ConfirmActionModal
        isOpen={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirmar'}
        cancelLabel={confirmState?.cancelLabel}
        variant={confirmState?.variant}
        icon={confirmState?.icon}
        isLoading={isConfirmLoading}
        modalKey="legal_cert_confirm_action_modal"
        onClose={() => {
          if (!isConfirmLoading) setConfirmState(null)
        }}
        onConfirm={async () => {
          if (!confirmState) return
          setIsConfirmLoading(true)
          try {
            await confirmState.onConfirm()
          } finally {
            setIsConfirmLoading(false)
            setConfirmState(null)
          }
        }}
      />
    </div>
  )
}
