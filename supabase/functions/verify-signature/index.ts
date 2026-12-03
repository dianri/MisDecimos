/**
 * verify-signature · Registra en servidor los actos firmados con certificado digital
 * (custodia del depositario, firma y renuncia de participación) tras verificar la firma.
 *
 * La app ya no puede insertar estas firmas directamente (trigger guard_client_*): esta
 * función comprueba quién llama, su relación con el décimo, que el documento firmado
 * corresponde al acto, que la firma CMS es válida y que el certificado encadena con una
 * autoridad admitida. Los datos de identidad se toman del certificado, no del cliente.
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { base64ToBytes, pemToDer, SignatureVerificationError, verifyCmsSignature } from "./verifyCms.ts"
import {
  checkCanonicalPayload,
  generateVerificationCode,
  isValidCertificationPhotoPath,
  PayloadCheckError,
  SIGNED_EVENT_TYPES,
  type SignedEventType,
} from "./payloadChecks.ts"
import { TRUSTED_ROOTS } from "./trustedRoots.ts"

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const MAX_SIGNATURE_B64 = 200_000
const MAX_EXTRA_CERTS = 6
const MAX_CERT_B64 = 20_000
const ISSUER_FETCH_TIMEOUT_MS = 5000
const MAX_ISSUER_BYTES = 64 * 1024

const trustedRootsDer = TRUSTED_ROOTS.map((r) => pemToDer(r.pem))

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function fail(status: number, code: string, error: string): Response {
  return json(status, { ok: false, code, error })
}

/** Descarga un certificado intermedio (DER o PEM) con límite de tiempo y tamaño. */
async function fetchIssuer(url: string): Promise<Uint8Array | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ISSUER_FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { signal: controller.signal, redirect: 'follow' })
    if (!res.ok) return null
    const buf = new Uint8Array(await res.arrayBuffer())
    if (buf.byteLength === 0 || buf.byteLength > MAX_ISSUER_BYTES) return null
    const text = new TextDecoder().decode(buf.slice(0, 40))
    return text.includes('-----BEGIN') ? pemToDer(new TextDecoder().decode(buf)) : buf
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return fail(405, 'METHOD', 'Método no permitido')

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return fail(401, 'NO_AUTH', 'Falta la sesión')

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  if (!supabaseUrl || !anonKey || !serviceKey) return fail(500, 'CONFIG', 'Configuración incompleta')

  const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } })
  const { data: { user }, error: userErr } = await userClient.auth.getUser()
  if (userErr || !user) return fail(401, 'NO_AUTH', 'Sesión no válida o caducada')
  const uid = user.id

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail(400, 'BAD_REQUEST', 'Petición no válida')
  }

  const eventType = body.event_type as SignedEventType
  const ticketId = String(body.ticket_id ?? '')
  const payload = String(body.canonical_payload ?? '')
  const signatureB64 = String(body.signature_b64 ?? '').trim()
  const certMethod = body.cert_method === 'autofirma' ? 'autofirma' : body.cert_method === 'p12' ? 'p12' : null
  const extraCerts = Array.isArray(body.certificates_b64) ? body.certificates_b64 : []

  if (!SIGNED_EVENT_TYPES.includes(eventType)) return fail(400, 'BAD_REQUEST', 'Acto no admitido')
  if (!/^[0-9a-f-]{36}$/i.test(ticketId)) return fail(400, 'BAD_REQUEST', 'Décimo no válido')
  if (!certMethod) return fail(400, 'BAD_REQUEST', 'Método de firma no válido')
  if (!signatureB64 || signatureB64.length > MAX_SIGNATURE_B64) return fail(400, 'BAD_REQUEST', 'Firma vacía o demasiado grande')
  if (extraCerts.length > MAX_EXTRA_CERTS || extraCerts.some((c) => typeof c !== 'string' || c.length > MAX_CERT_B64)) {
    return fail(400, 'BAD_REQUEST', 'Certificados adjuntos no válidos')
  }

  const admin = createClient(supabaseUrl, serviceKey)

  const { data: ticket } = await admin
    .from('tickets')
    .select('id, owner_id, number, draw_date, draw_name, serie, fraccion, ticket_price, status')
    .eq('id', ticketId)
    .maybeSingle()
  if (!ticket) return fail(404, 'NOT_FOUND', 'Décimo no encontrado')

  const { data: certification } = await admin
    .from('ticket_certifications')
    .select('id, photo_sha256')
    .eq('ticket_id', ticketId)
    .maybeSingle()

  // Relación del usuario con el décimo y datos esperados en el documento firmado
  let sharePercentage: number | null = null
  let participationId: string | null = null
  let photoSha256: string | null = null
  let photoPath: string | null = null

  if (eventType === 'CUSTODY_CERTIFIED') {
    if (ticket.owner_id !== uid) return fail(403, 'FORBIDDEN', 'Solo el depositario puede certificar la custodia')
    if (certification) return fail(409, 'ALREADY_CERTIFIED', 'Este décimo ya tiene la custodia certificada')
    photoSha256 = typeof body.photo_sha256 === 'string' && /^[0-9a-f]{64}$/.test(body.photo_sha256) ? body.photo_sha256 : null
    photoPath = isValidCertificationPhotoPath(body.photo_path, uid, ticketId) ? String(body.photo_path) : null
    if (!photoSha256 || !photoPath) return fail(400, 'BAD_REQUEST', 'Falta la fotografía del anverso del décimo')
    const folder = `${uid}/${ticketId}`
    const fileName = photoPath.slice(folder.length + 1)
    const { data: files } = await admin.storage.from('ticket-certifications').list(folder, { search: fileName })
    if (!files?.some((f) => f.name === fileName)) return fail(400, 'BAD_REQUEST', 'No se encuentra la fotografía subida')
    sharePercentage = 100
  } else {
    participationId = typeof body.participation_id === 'string' ? body.participation_id : null
    if (!participationId) return fail(400, 'BAD_REQUEST', 'Falta la participación')
    const { data: share } = await admin
      .from('ownership_shares')
      .select('id, ticket_id, user_id, role, status, percentage')
      .eq('id', participationId)
      .maybeSingle()
    if (!share || share.ticket_id !== ticketId || share.user_id !== uid) {
      return fail(403, 'FORBIDDEN', 'Esta participación no es tuya')
    }
    if (share.status !== 'ACEPTADA' || !(Number(share.percentage) > 0)) {
      return fail(409, 'BAD_STATE', 'La participación no está activa')
    }
    sharePercentage = Number(share.percentage)
    photoSha256 = certification?.photo_sha256 ?? null
  }

  try {
    checkCanonicalPayload(payload, {
      eventType,
      ticket,
      actorUserId: uid,
      sharePercentage,
      photoSha256,
      now: new Date(),
    })
  } catch (err) {
    if (err instanceof PayloadCheckError) return fail(400, err.code, err.message)
    throw err
  }

  let verified
  try {
    verified = await verifyCmsSignature({
      signatureB64,
      payload,
      trustedRootsDer,
      extraCertificatesDer: extraCerts.map((c) => base64ToBytes(String(c))),
      fetchIssuer,
    })
  } catch (err) {
    if (err instanceof SignatureVerificationError) return fail(400, err.code, err.message)
    console.error('[verify-signature] Error al verificar:', err)
    return fail(400, 'BAD_SIGNATURE', 'No se pudo verificar la firma')
  }

  const { identity } = verified
  const ticketPrice = Number(ticket.ticket_price || 20)
  const verificationMeta = {
    verified_by_server: true,
    cert_chain: verified.chain,
    cert_valid_to: identity.validTo,
    cms_signing_time: verified.signedAtIso,
  }
  const legalEvent = {
    ticket_id: ticketId,
    participation_id: participationId,
    actor_user_id: uid,
    event_type: eventType,
    actor_name: identity.fullName,
    actor_nif: identity.nif,
    cert_issuer: identity.issuer,
    cert_serial: identity.serialNumber,
    cert_method: certMethod,
    signature_b64: signatureB64,
    payload_sha256: verified.payloadSha256,
    share_percentage: sharePercentage,
    share_amount: Math.round(ticketPrice * (sharePercentage ?? 0)) / 100,
  }

  if (eventType === 'CUSTODY_CERTIFIED') {
    const verificationCode = generateVerificationCode()
    const { data: cert, error: certErr } = await admin
      .from('ticket_certifications')
      .insert({
        ticket_id: ticketId,
        custodian_user_id: uid,
        status: 'certified',
        photo_path: photoPath,
        photo_sha256: photoSha256,
        custodian_name: identity.fullName,
        custodian_nif: identity.nif,
        cert_issuer: identity.issuer,
        cert_serial: identity.serialNumber,
        cert_method: certMethod,
        signature_b64: signatureB64,
        payload_sha256: verified.payloadSha256,
        verification_code: verificationCode,
      })
      .select('id')
      .single()
    if (certErr || !cert) {
      console.error('[verify-signature] Error al guardar la certificación:', certErr)
      return fail(409, 'STORE_FAILED', 'No se pudo guardar la certificación')
    }
    const { error: evErr } = await admin.from('ticket_legal_events').insert({
      ...legalEvent,
      metadata: { ...verificationMeta, verification_code: verificationCode, photo_sha256: photoSha256 },
    })
    if (evErr) {
      console.error('[verify-signature] Error al guardar el evento legal:', evErr)
      await admin.from('ticket_certifications').delete().eq('id', cert.id)
      return fail(500, 'STORE_FAILED', 'No se pudo registrar la certificación')
    }
    return json(200, { ok: true, verification_code: verificationCode, identity })
  }

  const { error: evErr } = await admin.from('ticket_legal_events').insert({ ...legalEvent, metadata: verificationMeta })
  if (evErr) {
    console.error('[verify-signature] Error al guardar el evento legal:', evErr)
    return fail(500, 'STORE_FAILED', 'No se pudo registrar la firma')
  }
  return json(200, { ok: true, identity })
})
