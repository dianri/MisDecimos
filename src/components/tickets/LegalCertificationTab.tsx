import React, { useState, useEffect, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import type { Database } from '../../types/database.types'
import type { OwnershipShare, PendingInvite } from './OwnershipBreakdownCard'
import { CertificateSignModal } from './CertificateSignModal'
import { TicketPhotoCaptureModal } from './TicketPhotoCaptureModal'
import { ConfirmActionModal } from '../common/ConfirmActionModal'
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
  generateVerificationCode,
  computeSha256Hex,
  buildCanonicalLegalPayload,
} from '../../lib/legalCustody'
import { generateLegalCustodyPdf } from '../../lib/legalPdfGenerator'
import { extractSupabaseErrorMessage } from '../../lib/legalAuditHelper'
import {
  evaluateHandwrittenAccordionState,
  resolveEffectiveSignerIdentity,
} from '../../lib/handwrittenCustody'
import { buildCustodySignedNotifications } from '../../lib/custodyNotifications'
import {
  canReplaceCertificationPhoto,
  computeBlobSha256Hex,
  extractSha256FromScannedPhotoName,
} from '../../lib/scannedPhotoHelper'
import { getShareBadgeState, getShareDisplayName } from '../../lib/shareDisplayHelper'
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
  ChevronDown,
  LogOut,
  Bell,
  X,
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
  const [isDigitalCertOpen, setIsDigitalCertOpen] = useState(true)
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
  }, [signModalMode, ticket, photoSha256, certification?.photo_sha256, user?.id, userShare])

  const handleCertifyCustody = async (sig: DigitalSignatureResult) => {
    if (!user?.id || !sharedPhotoSha256 || (!photoFile && !existingPhotoPath)) {
      throw new Error('Debes adjuntar la fotografía del anverso del décimo antes de certificar.')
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

    const verificationCode = generateVerificationCode()

    const { error: certErr } = await supabase.from('ticket_certifications').insert({
      ticket_id: ticket.id,
      custodian_user_id: user.id,
      status: 'certified',
      photo_path: finalStoragePath!,
      photo_sha256: sharedPhotoSha256,
      custodian_name: sig.identity.fullName,
      custodian_nif: sig.identity.nif,
      cert_issuer: sig.identity.issuer,
      cert_serial: sig.identity.serialNumber,
      cert_method: sig.method,
      signature_b64: sig.signatureB64,
      payload_sha256: sig.payloadSha256,
      verification_code: verificationCode,
      signed_at: sig.signedAtIso,
    })

    if (certErr) {
      if (photoFile && finalStoragePath) {
        await supabase.storage.from('ticket-certifications').remove([finalStoragePath])
      }
      throw new Error(certErr.message)
    }

    await supabase.from('ticket_legal_events').insert({
      ticket_id: ticket.id,
      actor_user_id: user.id,
      event_type: 'CUSTODY_CERTIFIED',
      actor_name: sig.identity.fullName,
      actor_nif: sig.identity.nif,
      cert_issuer: sig.identity.issuer,
      cert_serial: sig.identity.serialNumber,
      cert_method: sig.method,
      signature_b64: sig.signatureB64,
      payload_sha256: sig.payloadSha256,
      share_percentage: 100,
      share_amount: Number(ticket.ticket_price || 20),
      metadata: { verification_code: verificationCode, photo_sha256: photoSha256 },
    })

    // Notificar de forma no bloqueante a todos los partícipes activos
    try {
      const notifPayloads = buildCustodySignedNotifications({
        ticket,
        shares,
        signerUserId: user.id,
        method: 'digital',
        verificationCode,
      })
      if (notifPayloads.length > 0) {
        await supabase.from('notifications').insert(notifPayloads)
      }
    } catch (notifErr) {
      console.warn('No se pudieron enviar las notificaciones de certificación digital:', notifErr)
    }

    setFeedback({
      type: 'success',
      text: `Custodia certificada correctamente (${verificationCode}).`,
    })
    await onRefresh()
  }

  const handleParticipantSign = async (sig: DigitalSignatureResult) => {
    if (!user?.id || !userShare) return
    const pct = Number(userShare.percentage)
    const amount = (Number(ticket.ticket_price || 20) * pct) / 100

    const { error } = await supabase.from('ticket_legal_events').insert({
      ticket_id: ticket.id,
      participation_id: userShare.id,
      actor_user_id: user.id,
      event_type: 'PARTICIPATION_SIGNED',
      actor_name: sig.identity.fullName,
      actor_nif: sig.identity.nif,
      cert_issuer: sig.identity.issuer,
      cert_serial: sig.identity.serialNumber,
      cert_method: sig.method,
      signature_b64: sig.signatureB64,
      payload_sha256: sig.payloadSha256,
      share_percentage: pct,
      share_amount: amount,
    })

    if (error) throw new Error(error.message)

    setFeedback({
      type: 'success',
      text: `Participación firmada digitalmente (${sig.identity.nif}).`,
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

      const insertRenounceEvent = async () => {
        const { error: insertErr } = await supabase.from('ticket_legal_events').insert({
          ticket_id: ticket.id,
          participation_id: userShare.id,
          actor_user_id: user.id,
          event_type: 'PARTICIPATION_RENOUNCED',
          actor_name:
            sig?.identity.fullName ||
            profile?.display_name ||
            user.email?.split('@')[0] ||
            'Partícipe',
          actor_nif: sig?.identity.nif || null,
          cert_issuer: sig?.identity.issuer || null,
          cert_serial: sig?.identity.serialNumber || null,
          cert_method: sig?.method || null,
          signature_b64: sig?.signatureB64 || null,
          payload_sha256: payloadHash,
          share_percentage: pct,
          share_amount: amount,
        })
        if (insertErr) throw insertErr
      }

      if (sig) {
        // Si hay firma digital de renuncia, registrar el evento antes del RPC para que el trigger BEFORE UPDATE lo valide
        await insertRenounceEvent()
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
      const requesterName =
        profile?.display_name || user.email?.split('@')[0] || 'Un partícipe'
      const { error } = await supabase.from('notifications').insert({
        user_id: ticket.owner_id,
        ticket_id: ticket.id,
        type: 'CUSTODY_SIGN_REQUEST',
        title: `Solicitud de firma legal · Décimo #${ticket.number}`,
        body: `${requesterName} solicita que certifiques legalmente la custodia del décimo #${ticket.number}.`,
        action_url: `/billetes/${ticket.id}?tab=certification`,
        metadata: { ticket_id: ticket.id, tab: 'certification' },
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
    if (!certification && handwrittenSignatures.length === 0) return
    setIsDownloadingPdf(true)
    setFeedback(null)
    try {
      let photoBytes: Uint8Array | null = null
      let photoMimeType: string | null = null

      const photoPath =
        certification?.photo_path ||
        handwrittenSignatures.find((h) => h.photo_path)?.photo_path ||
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
        handwrittenSignatures.find((h) => h.photo_sha256)?.photo_sha256 ||
        null
      const verificationCode =
        certification?.verification_code || handwrittenSignatures[0]?.verification_code || 'LEGAL'

      const pdfBytes = await generateLegalCustodyPdf({
        ticket: {
          id: ticket.id,
          number: ticket.number,
          serie: ticket.serie,
          fraccion: ticket.fraccion,
          draw_name: ticket.draw_name,
          draw_date: ticket.draw_date,
          ticket_price: ticket.ticket_price,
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
                  ? handwrittenSignatures.find((h) => h.signer_role === 'custodian')
                  : handwrittenSignatures.find((h) => h.participation_id === s.id)
              const appName =
                s.role === 'PROPIETARIO'
                  ? s.profiles?.display_name ||
                    s.profiles?.email?.split('@')[0] ||
                    certification?.custodian_name ||
                    'Depositario'
                  : getShareDisplayName(s, idx)

              // Precedencia absoluta del Certificado Digital sobre Firma Manuscrita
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
              handwrittenSignatures.find((h) => h.signer_role === 'custodian')?.signature_image_b64 ||
              null
          } else if (ev.event_type === 'HANDWRITTEN_PARTICIPATION_SIGNED') {
            signaturePngBase64 =
              handwrittenSignatures.find(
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
        handwrittenSigners: handwrittenSignatures.map((hw) => {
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
        ? `MisDecimos_Certificado_${ticket.number}_${verificationCode}.pdf`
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

      {/* Vista única compartida de la fotografía del anverso del décimo */}
      {hasCapturedPhoto && sharedPhotoUrl && (
        <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] p-4 space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
              Anverso del décimo #{ticket.number}
            </span>
            {sharedPhotoSha256 && (
              <span className="text-[10px] font-mono text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55">
                SHA-256: {sharedPhotoSha256.slice(0, 12)}...
              </span>
            )}
          </div>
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
        </div>
      )}

      {/* SECCIÓN 1 — Certificado Digital (Acordeón abierto por defecto) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setIsDigitalCertOpen((prev) => !prev)}
          aria-expanded={isDigitalCertOpen}
          className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#3A5245] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#C5A880]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Certificado Digital
              </h3>
              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 break-words">
                {certification
                  ? `Validez jurídica plena · Verificación: ${certification.verification_code}`
                  : 'Validez jurídica plena · AutoFirma o archivo .p12 / .pfx'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {certification && (
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                  lockState.isLocked
                    ? 'bg-[#3A5245] text-white'
                    : 'bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]'
                }`}
              >
                {lockState.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{lockState.isLocked ? 'Bloqueado' : 'Editable'}</span>
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55 transition-transform duration-200 ${
                isDigitalCertOpen ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {isDigitalCertOpen && (
          <div className="px-4 sm:px-5 pb-5 pt-1 space-y-4 border-t border-black/[0.06] dark:border-white/[0.08]">
            {certification ? (
              <div className="space-y-3 pt-2">
                <div className="p-3.5 rounded-2xl bg-[#FCF9F3] dark:bg-[#262017] border border-[#C5A880]/45 space-y-1.5 text-xs">
                  <p className="font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {certification.custodian_name} · NIF {certification.custodian_nif}
                  </p>
                  <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
                    Emisor: {certification.cert_issuer} · Serie: {certification.cert_serial}
                  </p>
                  <p className="text-[11px] font-mono text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65 break-all">
                    SHA-256 anverso: {certification.photo_sha256}
                  </p>
                </div>

                <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70 leading-relaxed">
                  <strong>{lockState.statusLabel}:</strong> {lockState.statusDescription}
                </p>
              </div>
            ) : isOwner ? (
              <div className="space-y-3.5 pt-2">
                <div className="p-3.5 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[11px] text-[#1D1D1F]/75 dark:text-[#F5F5F7]/75 leading-relaxed">
                  Al certificar la custodia declaras bajo tu responsabilidad que posees físicamente el
                  décimo <strong>#{ticket.number}</strong> y custodias las participaciones asignadas.
                </div>

                {/* Input oculto para galería/archivo (sin capture) */}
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

                {!hasCapturedPhoto && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Fotografía del anverso del décimo (cara frontal donde aparece el número, serie y fracción)
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCameraModalOpen(true)}
                      className="w-full flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl border border-dashed border-[#C5A880]/70 bg-[#FCF9F3] dark:bg-[#262017] hover:bg-[#C5A880]/15 transition cursor-pointer text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      <Camera className="w-4 h-4 text-[#C5A880] shrink-0" />
                      <span>Adjuntar o capturar foto del anverso (cara frontal donde se ve el número)</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!sharedPhotoSha256 || (!photoFile && !existingPhotoPath)}
                  onClick={() => setSignModalMode('custody')}
                  className="w-full py-3 px-4 rounded-2xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-bold flex items-center justify-center gap-2 transition disabled:opacity-45 cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Certificar custodia con certificado digital</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                <p className="text-xs text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
                  El depositario aún no ha certificado digitalmente la custodia de este décimo.
                </p>

                {userShare && (userShare.status === 'ACEPTADA' || userShare.status === 'PENDIENTE') && (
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
                        : 'Solicitar firma al propietario'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Botón unificado del partícipe dentro de Certificado Digital (encima de Descargar PDF) */}
            {!isOwner && certification && userShare && userShare.status === 'ACEPTADA' && (
              <button
                type="button"
                onClick={
                  hasCurrentUserSigned
                    ? () => setSignModalMode('participant_renounce')
                    : () => setSignModalMode('participant_sign')
                }
                disabled={isProcessing}
                className={`w-full py-2.5 px-4 rounded-2xl font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap text-xs sm:text-sm transition disabled:opacity-45 cursor-pointer ${
                  hasCurrentUserSigned
                    ? 'bg-[#D04848]/10 hover:bg-[#D04848]/20 text-[#D04848] border border-[#D04848]/25'
                    : 'bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F]'
                }`}
              >
                {isProcessing ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
                ) : hasCurrentUserSigned ? (
                  <LogOut className="w-4 h-4 shrink-0" />
                ) : (
                  <FileSignature className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {hasCurrentUserSigned
                    ? 'Renunciar con certificado digital'
                    : 'Firmar participación con certificado digital'}
                </span>
              </button>
            )}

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
                  {isDownloadingPdf ? 'Generando PDF legal...' : 'Descargar Documento Legal (PDF)'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Partícipes y Firmas (aceptados, renunciados e invitaciones pendientes) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] p-5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[#C5A880]" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
              Partícipes y Firmas ({participantShares.length + activePendingInvites.length})
            </h4>
          </div>
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="p-1.5 rounded-xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition active:scale-95 cursor-pointer"
            title="Actualizar partícipes y firmas"
            aria-label="Actualizar partícipes y firmas"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-[#C5A880]' : ''}`} />
          </button>
        </div>

        {participantShares.length + activePendingInvites.length === 0 ? (
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
            Aún no hay participaciones registradas en este décimo.
          </p>
        ) : (
          <div className="space-y-2">
            {participantShares.map((s, idx) => {
              const sig = participantSignatureByShareId.get(s.id)
              const name = getShareDisplayName(s, idx)
              return (
                <div
                  key={s.id}
                  className="p-3 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                      {sig ? `${sig.actor_name} (${name})` : name} ({s.percentage}%)
                    </p>
                    <p className="text-[11px] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
                      {s.status === 'RENUNCIADA'
                        ? 'Participación renunciada'
                        : sig
                        ? `Firmada con certificado · ${sig.actor_nif || ''}`
                        : s.status === 'ACEPTADA'
                        ? 'Aceptación estándar'
                        : 'Pendiente de aceptar'}
                    </p>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                      s.status === 'RENUNCIADA'
                        ? 'bg-black/10 dark:bg-white/10 text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60'
                        : sig
                        ? 'bg-[#3A5245] text-white'
                        : 'bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]'
                    }`}
                  >
                    {s.status === 'RENUNCIADA' ? 'Renunciada' : sig ? 'Firmada' : s.status}
                  </span>
                </div>
              )
            })}

            {activePendingInvites.map((inv, idx) => {
              const inviteName = getShareDisplayName(inv, participantShares.length + idx)
              const badgeState = getShareBadgeState(inv)
              return (
              <div
                key={inv.id}
                className="p-3 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
                    {inviteName} ({inv.percentage}%)
                  </p>
                  <p className="text-[11px] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
                    {badgeState === 'ENVIADA' ? 'Invitación enviada · Pendiente de aceptar' : 'Pendiente de aceptar'}
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                    badgeState === 'ENVIADA'
                      ? 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300'
                      : 'bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]'
                  }`}
                >
                  {badgeState === 'ENVIADA' ? 'Enviada' : 'Pendiente'}
                </span>
              </div>
              )
            })}
          </div>
        )}

        {/* Renuncia simple del partícipe cuando su participación aún no tiene firma digital */}
        {!isOwner && userShare && userShare.status === 'ACEPTADA' && !hasCurrentUserSigned && (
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
              <span>Renunciar a participación</span>
            </button>
          </div>
        )}
      </div>

      {/* SECCIÓN 2 — Firma Manuscrita (Acordeón cerrado por defecto) */}
      <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08] shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={() => setIsHandwrittenOpen((prev) => !prev)}
          aria-expanded={isHandwrittenOpen}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9] flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Firma Manuscrita
              </h3>
              <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 truncate">
                Acuerdo privado con firma táctil en pantalla
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
            {handwrittenAccordionState.hasCurrentUserHandwrittenSigned ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#3A5245] text-white">
                Firmada por ti
              </span>
            ) : (
              <>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#1D1D1F]/[0.06] dark:bg-[#F5F5F7]/[0.08] text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
                  Opcional
                </span>
                {handwrittenAccordionState.otherActiveHandwrittenCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#C5A880]/20 text-[#73562E] dark:text-[#E5CFA9]">
                    {handwrittenAccordionState.otherActiveHandwrittenCount === 1
                      ? '1 partícipe firmado'
                      : `${handwrittenAccordionState.otherActiveHandwrittenCount} partícipes firmados`}
                  </span>
                )}
              </>
            )}
            <ChevronDown
              className={`w-4 h-4 text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55 transition-transform duration-200 ${
                isHandwrittenOpen ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        {isHandwrittenOpen && (
          <div className="px-5 pb-5 pt-1 border-t border-black/[0.06] dark:border-white/[0.08]">
            <HandwrittenSignatureTab
              ticket={ticket}
              shares={shares}
              isOwner={isOwner}
              userShare={userShare}
              certification={certification}
              handwrittenSignatures={handwrittenSignatures}
              legalEvents={legalEvents}
              sharedPhotoFile={photoFile}
              sharedPhotoPath={existingPhotoPath}
              sharedPhotoSha256={sharedPhotoSha256}
              hasSharedPhoto={hasCapturedPhoto}
              onSharedPhotoSelected={handlePhotoSelected}
              onRefresh={onRefresh}
              onRenounced={onRenounced}
            />
          </div>
        )}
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

      {/* Modal unificado de firma digital */}
      <CertificateSignModal
        isOpen={signModalMode !== null}
        onClose={() => setSignModalMode(null)}
        title={
          signModalMode === 'custody'
            ? 'Certificar custodia del décimo'
            : signModalMode === 'participant_renounce'
            ? 'Firmar renuncia de participación'
            : 'Firmar participación con certificado'
        }
        legalStatement={
          signModalMode === 'custody'
            ? `Declaro bajo mi responsabilidad ser depositario físico del décimo nº ${ticket.number} (${ticket.draw_name}, ${ticket.draw_date}) y custodiar las participaciones registradas en Mis Décimos.`
            : signModalMode === 'participant_renounce'
            ? `Declaro mi renuncia voluntaria e irrevocable a la participación del ${userShare?.percentage || 0}% sobre el décimo nº ${ticket.number}, reintegrando dicha cuota al depositario.`
            : `Confirmo digitalmente mi participación del ${userShare?.percentage || 0}% sobre el décimo nº ${ticket.number} (${ticket.draw_name}, ${ticket.draw_date}) custodiado por el depositario.`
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
