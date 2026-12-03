import { invokeEdgeFunction } from '../lib/invokeEdgeFunction'
import type { DigitalSignatureResult } from '../lib/digitalSignature'

export type VerifiedSignatureEvent = 'CUSTODY_CERTIFIED' | 'PARTICIPATION_SIGNED' | 'PARTICIPATION_RENOUNCED'

export interface VerifiedSignatureResponse {
  ok: boolean
  verification_code?: string
  identity?: { fullName: string; nif: string; issuer: string; serialNumber: string }
  error?: string
}

/**
 * Envía una firma con certificado digital a la Edge Function verify-signature, que la verifica
 * (firma CMS, cadena del certificado y documento firmado) y la registra en el servidor.
 * La app ya no puede guardar estas firmas directamente.
 */
export async function submitVerifiedSignature(params: {
  eventType: VerifiedSignatureEvent
  ticketId: string
  sig: DigitalSignatureResult
  participationId?: string
  photoPath?: string
  photoSha256?: string
}): Promise<VerifiedSignatureResponse> {
  const data = await invokeEdgeFunction<VerifiedSignatureResponse>('verify-signature', {
    body: {
      event_type: params.eventType,
      ticket_id: params.ticketId,
      participation_id: params.participationId,
      canonical_payload: params.sig.canonicalPayload,
      signature_b64: params.sig.signatureB64,
      certificates_b64: params.sig.certificatesB64 ?? [],
      cert_method: params.sig.method,
      photo_path: params.photoPath,
      photo_sha256: params.photoSha256,
    },
  })
  if (!data?.ok) {
    throw new Error(data?.error || 'No se pudo verificar la firma digital.')
  }
  return data
}
