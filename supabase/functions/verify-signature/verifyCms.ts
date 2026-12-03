/**
 * Verificación en servidor de una firma CMS/CAdES (PKCS#7 SignedData, contenido separado)
 * generada con un archivo .p12 o con AutoFirma sobre el payload canónico de MisDecimos.
 *
 * Comprueba:
 *  1. Que la firma es criptográficamente válida para ese payload (messageDigest + firma).
 *  2. Que el certificado del firmante está vigente.
 *  3. Que su cadena llega a una raíz de confianza (con intermedios incluidos en la firma,
 *     enviados aparte o descargados de la URL «caIssuers» del propio certificado, solo
 *     desde dominios permitidos).
 * Y devuelve la identidad extraída del certificado (nombre, NIF, emisor, número de serie),
 * que el servidor usa en lugar de la que diga el cliente.
 *
 * Módulo puro (sin Deno ni Supabase) para poder probarlo con Node.
 */
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'

export interface VerifiedIdentity {
  fullName: string
  nif: string
  issuer: string
  serialNumber: string
  validFrom: string
  validTo: string
}

export interface VerifyCmsResult {
  identity: VerifiedIdentity
  payloadSha256: string
  signedAtIso: string | null
  chain: string[]
}

export class SignatureVerificationError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export type IssuerFetcher = (url: string) => Promise<Uint8Array | null>

const NIF_NIE_REGEX = /\b([XYZ]\d{7}[A-Z]|\d{8}[A-Z])\b/i
const OID_CN = '2.5.4.3'
const OID_SERIAL = '2.5.4.5'
const OID_GIVEN_NAME = '2.5.4.42'
const OID_SURNAME = '2.5.4.4'
const OID_ORG = '2.5.4.10'
const OID_AIA = '1.3.6.1.5.5.7.1.1'
const OID_CA_ISSUERS = '1.3.6.1.5.5.7.48.2'
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5'
const OID_SIGNED_DATA = '1.2.840.113549.1.7.2'
const OID_BASIC_CONSTRAINTS = '2.5.29.19'

/** Dominios desde los que se aceptan descargas de certificados intermedios (AIA caIssuers). */
export const ALLOWED_ISSUER_HOSTS = [
  'fnmt.es',
  'fnmt.gob.es',
  'accv.es',
  'izenpe.com',
  'izenpe.eus',
  'firmaprofesional.com',
]

let cryptoReady = false
function ensureCryptoEngine(): void {
  if (cryptoReady) return
  const webcrypto = globalThis.crypto
  if (!webcrypto?.subtle) throw new Error('Web Crypto no disponible')
  pkijs.setEngine('webcrypto', new pkijs.CryptoEngine({ name: 'webcrypto', crypto: webcrypto }))
  cryptoReady = true
}

export function base64ToBytes(b64: string): Uint8Array {
  let text = String(b64 || '').trim()
  // AutoFirma en Android puede devolver los segmentos con escapes de URL (%2B, %2F, %3D)
  if (/%[0-9a-f]{2}/i.test(text)) {
    try {
      text = decodeURIComponent(text)
    } catch {
      // se queda como está
    }
  }
  const clean = text
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/=]/g, '')
  // Varios bloques base64 concatenados (cada uno con su relleno «=»): se decodifican por separado
  const blocks = clean.split(/=+/).filter(Boolean)
  const parts = blocks.map((block) => {
    const bin = atob(block + '='.repeat((4 - (block.length % 4)) % 4))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
    return out
  })
  const total = parts.reduce((n, p) => n + p.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/**
 * Certificados adjuntos (opcionales): uno que no se pueda decodificar se ignora en lugar de
 * hacer fallar la verificación; el CMS ya lleva normalmente el certificado del firmante.
 */
export function decodeExtraCertificates(list: unknown[]): Uint8Array[] {
  const out: Uint8Array[] = []
  for (const item of list) {
    try {
      const bytes = base64ToBytes(String(item))
      if (bytes.length > 0) out.push(bytes)
    } catch {
      // se ignora
    }
  }
  return out
}

export function pemToDer(pem: string): Uint8Array {
  return base64ToBytes(pem.replace(/-----(BEGIN|END) CERTIFICATE-----/g, ''))
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

function bytesToHex(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  return Array.from(view)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  return bytesToHex(await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes)))
}

export function parseCertificate(der: Uint8Array): pkijs.Certificate | null {
  try {
    const asn1 = asn1js.fromBER(toArrayBuffer(der))
    if (asn1.offset === -1) return null
    return new pkijs.Certificate({ schema: asn1.result })
  } catch {
    return null
  }
}

/** Certificados DER concatenados (cadena de Android KeyChain): los separa uno a uno. */
export function parseCertificates(der: Uint8Array, max = 6): pkijs.Certificate[] {
  const out: pkijs.Certificate[] = []
  let rest = der
  while (rest.byteLength > 0 && out.length < max) {
    const asn1 = asn1js.fromBER(toArrayBuffer(rest))
    if (asn1.offset === -1 || asn1.offset <= 0) break
    try {
      out.push(new pkijs.Certificate({ schema: asn1.result }))
    } catch {
      break
    }
    rest = rest.subarray(asn1.offset)
  }
  return out
}

function attr(name: pkijs.RelativeDistinguishedNames, oid: string): string {
  const found = name.typesAndValues.find((tv) => tv.type === oid)
  const value = (found?.value as { valueBlock?: { value?: unknown } } | undefined)?.valueBlock?.value
  return typeof value === 'string' ? value.trim() : ''
}

function certLabel(cert: pkijs.Certificate): string {
  return attr(cert.subject, OID_CN) || attr(cert.subject, OID_ORG) || 'certificado'
}

function isCa(cert: pkijs.Certificate): boolean {
  const ext = cert.extensions?.find((e) => e.extnID === OID_BASIC_CONSTRAINTS)
  return Boolean((ext?.parsedValue as { cA?: boolean } | undefined)?.cA)
}

export function extractNifFromText(raw: string): string | null {
  const upper = raw.toUpperCase()
  const m = upper.match(NIF_NIE_REGEX)
  if (m?.[1]) return m[1]
  const idces = upper.match(/IDCES-([XYZ]\d{7}[A-Z]|\d{8}[A-Z])/)
  return idces?.[1] ?? null
}

/** Misma lógica que la app (extractIdentityFromX509Cert), aplicada en el servidor. */
export function identityFromCertificate(cert: pkijs.Certificate): VerifiedIdentity {
  const cn = attr(cert.subject, OID_CN)
  const givenName = attr(cert.subject, OID_GIVEN_NAME)
  const surname = attr(cert.subject, OID_SURNAME)
  const serialAttr = attr(cert.subject, OID_SERIAL)
  const nif = extractNifFromText(serialAttr) || extractNifFromText(cn) || 'NO-ESPECIFICADO'

  let fullName = ''
  if (givenName && surname) {
    fullName = `${givenName} ${surname}`.trim()
  } else if (cn) {
    fullName = cn
      .replace(/(-\s*)?\bNIF\s+[A-Z0-9-]+/i, '')
      .replace(NIF_NIE_REGEX, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/^[\s\-–]+|[\s\-–]+$/g, '')
      .trim()
  }
  if (!fullName) fullName = cn || 'Titular certificado'

  const issuer = attr(cert.issuer, OID_CN) || attr(cert.issuer, OID_ORG) || 'Autoridad Certificadora'
  const serialNumber = bytesToHex(cert.serialNumber.valueBlock.valueHexView).toUpperCase() || 'SIN-SERIE'

  return {
    fullName: fullName.replace(/[<>\p{Cc}]/gu, '').slice(0, 120),
    nif,
    issuer: issuer.slice(0, 300),
    serialNumber: serialNumber.slice(0, 100),
    validFrom: cert.notBefore.value.toISOString(),
    validTo: cert.notAfter.value.toISOString(),
  }
}

/** URL «caIssuers» (AIA) del certificado, solo si es http(s) y de un dominio permitido. */
export function caIssuersUrl(cert: pkijs.Certificate, allowedHosts = ALLOWED_ISSUER_HOSTS): string | null {
  const ext = cert.extensions?.find((e) => e.extnID === OID_AIA)
  const descriptions =
    (ext?.parsedValue as { accessDescriptions?: pkijs.AccessDescription[] } | undefined)?.accessDescriptions ?? []
  for (const d of descriptions) {
    if (d.accessMethod !== OID_CA_ISSUERS || d.accessLocation.type !== 6) continue
    const url = String(d.accessLocation.value)
    try {
      const u = new URL(url)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') continue
      const host = u.hostname.toLowerCase()
      if (allowedHosts.some((h) => host === h || host.endsWith(`.${h}`))) return url
    } catch {
      // URL no válida: se ignora
    }
  }
  return null
}

function sameName(a: pkijs.RelativeDistinguishedNames, b: pkijs.RelativeDistinguishedNames): boolean {
  return a.isEqual(b)
}

/**
 * Verifica la firma CMS sobre el payload y la cadena de confianza del firmante.
 * Lanza SignatureVerificationError con un mensaje en español si algo no cuadra.
 */
export async function verifyCmsSignature(params: {
  signatureB64: string
  payload: string
  trustedRootsDer: Uint8Array[]
  extraCertificatesDer?: Uint8Array[]
  fetchIssuer?: IssuerFetcher
  now?: Date
  allowedIssuerHosts?: string[]
}): Promise<VerifyCmsResult> {
  ensureCryptoEngine()
  const now = params.now ?? new Date()

  let signedData: pkijs.SignedData
  try {
    const asn1 = asn1js.fromBER(toArrayBuffer(base64ToBytes(params.signatureB64)))
    if (asn1.offset === -1) throw new Error('asn1')
    const contentInfo = new pkijs.ContentInfo({ schema: asn1.result })
    if (contentInfo.contentType !== OID_SIGNED_DATA) throw new Error('tipo')
    signedData = new pkijs.SignedData({ schema: contentInfo.content })
  } catch {
    throw new SignatureVerificationError('BAD_FORMAT', 'La firma no es un paquete CMS/PKCS#7 válido.')
  }

  if (signedData.signerInfos.length !== 1) {
    throw new SignatureVerificationError('BAD_FORMAT', 'La firma debe tener exactamente un firmante.')
  }

  const embedded = (signedData.certificates ?? []).filter(
    (c): c is pkijs.Certificate => c instanceof pkijs.Certificate
  )
  const extra = (params.extraCertificatesDer ?? []).flatMap((d) => parseCertificates(d))
  // El firmante puede venir solo fuera del CMS (AutoFirma «cert|cms»): se añade al paquete.
  const pool: pkijs.Certificate[] = [...embedded]
  for (const c of extra) {
    if (!pool.some((p) => p.serialNumber.isEqual(c.serialNumber) && sameName(p.issuer, c.issuer))) pool.push(c)
  }
  signedData.certificates = pool

  const payloadBytes = new TextEncoder().encode(params.payload)
  let verification: pkijs.SignedDataVerifyResult
  try {
    verification = await signedData.verify({
      signer: 0,
      data: toArrayBuffer(payloadBytes),
      extendedMode: true,
      checkChain: false,
    })
  } catch (err) {
    const msg = (err as { message?: string })?.message || String(err)
    throw new SignatureVerificationError('BAD_SIGNATURE', `La firma no corresponde al documento firmado (${msg}).`)
  }
  if (!verification.signatureVerified || !verification.signerCertificate) {
    throw new SignatureVerificationError('BAD_SIGNATURE', 'La firma no corresponde al documento firmado.')
  }

  const signer = verification.signerCertificate
  if (isCa(signer)) {
    throw new SignatureVerificationError('BAD_CERT', 'El firmante es una autoridad de certificación, no una persona.')
  }
  if (now < signer.notBefore.value) {
    throw new SignatureVerificationError('CERT_NOT_YET_VALID', 'El certificado digital aún no es válido.')
  }
  if (now > signer.notAfter.value) {
    throw new SignatureVerificationError('CERT_EXPIRED', 'El certificado digital está caducado.')
  }

  // Cadena de confianza: intermedios del paquete, enviados aparte o descargados (AIA).
  const trusted = params.trustedRootsDer
    .map(parseCertificate)
    .filter((c): c is pkijs.Certificate => c !== null)
  const intermediates = pool.filter((c) => c !== signer)
  const allowedHosts = params.allowedIssuerHosts ?? ALLOWED_ISSUER_HOSTS
  let current = signer
  for (let hop = 0; hop < 4 && params.fetchIssuer; hop += 1) {
    const issuerKnown = [...trusted, ...intermediates].some((c) => sameName(c.subject, current.issuer))
    if (issuerKnown) {
      const next = intermediates.find((c) => sameName(c.subject, current.issuer))
      if (!next) break
      current = next
      continue
    }
    const url = caIssuersUrl(current, allowedHosts)
    if (!url) break
    const der = await params.fetchIssuer(url)
    const fetched = der ? parseCertificate(der) : null
    if (!fetched || !sameName(fetched.subject, current.issuer)) break
    intermediates.push(fetched)
    current = fetched
  }

  const engine = new pkijs.CertificateChainValidationEngine({
    trustedCerts: trusted,
    certs: [signer, ...intermediates],
    checkDate: now,
  })
  const chainResult = await engine.verify()
  if (!chainResult.result) {
    throw new SignatureVerificationError(
      'UNTRUSTED_ISSUER',
      `El certificado no lo emite una autoridad de certificación admitida (${attr(signer.issuer, OID_CN) || 'emisor desconocido'}).`
    )
  }

  const signingTimeAttr = verification.signerCertificate
    ? signedData.signerInfos[0].signedAttrs?.attributes.find((a) => a.type === OID_SIGNING_TIME)
    : undefined
  let signedAtIso: string | null = null
  const st = signingTimeAttr?.values?.[0] as { toDate?: () => Date } | undefined
  if (st && typeof st.toDate === 'function') {
    const d = st.toDate()
    if (!Number.isNaN(d.getTime())) signedAtIso = d.toISOString()
  }

  return {
    identity: identityFromCertificate(signer),
    payloadSha256: await sha256Hex(params.payload),
    signedAtIso,
    chain: (chainResult.certificatePath ?? []).map(certLabel),
  }
}
