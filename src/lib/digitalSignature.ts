import forge from 'node-forge'
import { computeSha256Hex } from './legalCustody.ts'

export type CertificateMethod = 'p12' | 'autofirma'

export interface ExtractedCertificateIdentity {
  fullName: string
  nif: string
  issuer: string
  serialNumber: string
  validFrom: string
  validTo: string
}

export interface DigitalSignatureResult {
  method: CertificateMethod
  identity: ExtractedCertificateIdentity
  signatureB64: string
  payloadSha256: string
  signedAtIso: string
  /** Documento exacto que se ha firmado: el servidor lo vuelve a comprobar con la firma. */
  canonicalPayload: string
  /** Certificados recibidos fuera del CMS (AutoFirma «cert|cms» o cadena del .p12), en base64. */
  certificatesB64?: string[]
}

const NIF_NIE_REGEX = /\b([XYZ]\d{7}[A-Z]|\d{8}[A-Z])\b/i
export const ALPHANUMERIC_ID_REGEX = /^[A-Za-z0-9]{1,20}$/

function getAttributeValue(
  attrs: forge.pki.CertificateField[],
  namesOrOids: string[]
): string | null {
  for (const attr of attrs) {
    const type = String(attr.type || '')
    const shortName = String(attr.shortName || '')
    const name = String(attr.name || '')
    if (namesOrOids.includes(type) || namesOrOids.includes(shortName) || namesOrOids.includes(name)) {
      if (typeof attr.value === 'string' && attr.value.trim()) {
        return attr.value.trim()
      }
    }
  }
  return null
}

/**
 * Extrae el NIF/DNI/NIE desde el campo serialNumber (OID 2.5.4.5) o desde el CN del certificado X.509.
 */
export function extractNifFromText(raw: string): string | null {
  const match = raw.toUpperCase().match(NIF_NIE_REGEX)
  if (match && match[1]) return match[1]
  // Patrón FNMT típico: "IDCES-12345678A"
  const idcesMatch = raw.toUpperCase().match(/IDCES-([XYZ]\d{7}[A-Z]|\d{8}[A-Z])/)
  if (idcesMatch && idcesMatch[1]) return idcesMatch[1]
  return null
}

/**
 * Extrae Nombre completo, NIF, Emisor y Número de serie de un certificado X.509 de node-forge.
 */
export function extractIdentityFromX509Cert(
  cert: forge.pki.Certificate,
  now: Date = new Date()
): ExtractedCertificateIdentity {
  if (cert.validity?.notBefore && now < cert.validity.notBefore) {
    throw new Error('El certificado digital aún no es válido (fecha de inicio futura).')
  }
  if (cert.validity?.notAfter && now > cert.validity.notAfter) {
    throw new Error('El certificado digital está caducado.')
  }

  const subjectAttrs = cert.subject?.attributes || []
  const issuerAttrs = cert.issuer?.attributes || []

  const cn = getAttributeValue(subjectAttrs, ['CN', 'commonName', '2.5.4.3']) || ''
  const givenName = getAttributeValue(subjectAttrs, ['givenName', 'GN', '2.5.4.42'])
  const surname = getAttributeValue(subjectAttrs, ['surname', 'SN', '2.5.4.4'])
  const serialAttr = getAttributeValue(subjectAttrs, ['serialNumber', '2.5.4.5']) || ''

  const nif =
    extractNifFromText(serialAttr) ||
    extractNifFromText(cn) ||
    'NO-ESPECIFICADO'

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

  if (!fullName) {
    fullName = cn || 'Titular certificado'
  }

  const issuerCn =
    getAttributeValue(issuerAttrs, ['CN', 'commonName', '2.5.4.3']) ||
    getAttributeValue(issuerAttrs, ['O', 'organizationName', '2.5.4.10']) ||
    'Autoridad Certificadora'

  const serialNumber = (cert.serialNumber || '').toUpperCase() || 'SIN-SERIE'

  return {
    fullName,
    nif,
    issuer: issuerCn,
    serialNumber,
    validFrom: cert.validity?.notBefore ? cert.validity.notBefore.toISOString() : '',
    validTo: cert.validity?.notAfter ? cert.validity.notAfter.toISOString() : '',
  }
}

/**
 * Lee un archivo .p12 / .pfx exclusivamente en memoria del navegador, valida el certificado
 * y genera una firma PKCS#7 / CMS detached con SHA-256 sobre el payload canónico.
 */
export async function signPayloadWithP12(params: {
  p12Bytes: ArrayBuffer | Uint8Array
  password: string
  canonicalPayload: string
  now?: Date
}): Promise<DigitalSignatureResult> {
  const bytes = params.p12Bytes instanceof Uint8Array ? params.p12Bytes : new Uint8Array(params.p12Bytes)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }

  let p12Asn1: forge.asn1.Asn1
  try {
    p12Asn1 = forge.asn1.fromDer(binary)
  } catch {
    throw new Error('El archivo seleccionado no es un contenedor PKCS#12 (.p12 / .pfx) válido.')
  }

  let p12: forge.pkcs12.Pkcs12Pfx
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, params.password)
  } catch {
    throw new Error('Contraseña incorrecta o archivo .p12/.pfx dañado.')
  }

  const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] || []
  const keyBags =
    p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ||
    p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ||
    []

  const cert = certBags.find((b) => Boolean(b.cert))?.cert
  const privateKey = keyBags.find((b) => Boolean(b.key))?.key as forge.pki.rsa.PrivateKey | undefined

  if (!cert || !privateKey) {
    throw new Error('El archivo .p12/.pfx no contiene un certificado y clave privada válidos.')
  }

  const identity = extractIdentityFromX509Cert(cert, params.now)
  const payloadSha256 = await computeSha256Hex(params.canonicalPayload)

  // Generar firma PKCS#7 / CMS detached con SHA-256
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(params.canonicalPayload, 'utf8')
  p7.addCertificate(cert)
  // Cadena del .p12 (intermedios), si viene: ayuda al servidor a verificar la confianza.
  for (const bag of certBags) {
    if (bag.cert && bag.cert !== cert) p7.addCertificate(bag.cert)
  }
  p7.addSigner({
    key: privateKey,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      {
        type: forge.pki.oids.contentType,
        value: forge.pki.oids.data,
      },
      {
        type: forge.pki.oids.messageDigest,
      },
      {
        type: forge.pki.oids.signingTime,
        value: (params.now || new Date()).toISOString(),
      },
    ],
  })
  p7.sign({ detached: true })

  const derBytes = forge.asn1.toDer(p7.toAsn1()).getBytes()
  const signatureB64 = forge.util.encode64(derBytes)

  return {
    method: 'p12',
    identity,
    signatureB64,
    payloadSha256,
    signedAtIso: (params.now || new Date()).toISOString(),
    canonicalPayload: params.canonicalPayload,
  }
}

/**
 * Genera un identificador de sesión estrictamente alfanumérico de 16 caracteres (<= 20 exigido por @firma).
 */
export function generateAutoFirmaSessionId(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const randomBytes = new Uint8Array(14)
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(randomBytes)
  } else {
    for (let i = 0; i < randomBytes.length; i += 1) {
      randomBytes[i] = Math.floor(Math.random() * 256)
    }
  }
  let suffix = ''
  for (const b of randomBytes) {
    suffix += chars[b % chars.length]
  }
  return `MD${suffix}`
}

export function getAutoFirmaRelayUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Record<string, string> }).env
      ? (import.meta as unknown as { env: Record<string, string> }).env.VITE_SUPABASE_URL
      : undefined
  const baseUrl = (envUrl || 'https://xmdghpyfrblmtjtevtru.supabase.co').replace(/\/+$/, '')
  return `${baseUrl}/functions/v1/autofirma-relay`
}

function toBase64UrlSafe(text: string): string {
  const stdB64 =
    typeof btoa === 'function'
      ? btoa(unescape(encodeURIComponent(text)))
      : Buffer.from(text, 'utf8').toString('base64')
  return stdB64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

/** Deshace escapes de URL (%2B, %2F, %3D) que algunas versiones de AutoFirma añaden. */
export function decodeUrlEscapes(text: string): string {
  if (!/%[0-9a-f]{2}/i.test(text)) return text
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Decodifica un segmento de AutoFirma de forma tolerante (escapes de URL, base64 URL-safe,
 * saltos de línea y varios bloques concatenados, cada uno con su relleno «=») a bytes binarios.
 */
export function decodeAutoFirmaSegment(segment: string): string {
  const clean = decodeUrlEscapes(String(segment || '').trim())
    .replace(/ /g, '+')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/=]/g, '')
  return clean
    .split(/=+/)
    .filter(Boolean)
    .map((block) => forge.util.decode64(block + '='.repeat((4 - (block.length % 4)) % 4)))
    .join('')
}

/**
 * Construye la URI oficial afirma://sign conforme a UrlParametersToSign de AutoFirma (@firma).
 */
export function buildAutoFirmaSignUrl(params: {
  canonicalPayload: string
  opId: string
  relayUrl?: string
}): string {
  if (!ALPHANUMERIC_ID_REGEX.test(params.opId)) {
    throw new Error(
      'El identificador de sesión de AutoFirma debe ser estrictamente alfanumérico y tener como máximo 20 caracteres.'
    )
  }

  const relay = params.relayUrl || getAutoFirmaRelayUrl()
  const dat = toBase64UrlSafe(params.canonicalPayload)

  const query = new URLSearchParams({
    op: 'sign',
    id: params.opId,
    stservlet: relay,
    rtservlet: relay,
    format: 'CAdES',
    algorithm: 'SHA256withRSA',
    mode: 'explicit',
    dat,
  })

  return `afirma://sign?${query.toString()}`
}

function isCaCertificate(cert: forge.pki.Certificate): boolean {
  try {
    const ext = cert.getExtension('basicConstraints') as { cA?: boolean } | null
    return ext?.cA === true
  } catch {
    return false
  }
}

function toHexPreview(derBytes: string, maxBytes = 12): string {
  const limit = Math.min(derBytes.length, maxBytes)
  const parts: string[] = []
  for (let i = 0; i < limit; i += 1) {
    parts.push(derBytes.charCodeAt(i).toString(16).padStart(2, '0'))
  }
  return parts.join(' ')
}

interface Asn1TlvNode {
  tag: number
  isConstructed: boolean
  isIndefinite: boolean
  headerStart: number
  valueStart: number
  valueEnd: number
  totalEnd: number
  bytes: Uint8Array
  children: Asn1TlvNode[]
}

function binaryStringToUint8Array(binary: string): Uint8Array {
  const arr = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    arr[i] = binary.charCodeAt(i) & 0xff
  }
  return arr
}

function bytesToHexUpper(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0').toUpperCase()
  }
  return out
}

function parseAsn1Tlv(bytes: Uint8Array, offset = 0, limit = bytes.length): Asn1TlvNode | null {
  if (offset >= limit || offset < 0) return null

  const headerStart = offset
  const firstTag = bytes[offset++]
  const isConstructed = (firstTag & 0x20) !== 0
  let tag = firstTag

  // High-tag-number form
  if ((firstTag & 0x1f) === 0x1f) {
    let multiTag = firstTag
    while (offset < limit) {
      const b = bytes[offset++]
      multiTag = (multiTag << 8) | b
      if ((b & 0x80) === 0) break
    }
    tag = multiTag
  }

  if (offset >= limit) return null
  const lenByte = bytes[offset++]

  if (lenByte === 0x80) {
    // BER indefinite length (only valid for constructed)
    if (!isConstructed) return null
    const valueStart = offset
    const children: Asn1TlvNode[] = []
    let cursor = valueStart
    while (cursor + 1 < limit) {
      if (bytes[cursor] === 0x00 && bytes[cursor + 1] === 0x00) {
        return {
          tag,
          isConstructed,
          isIndefinite: true,
          headerStart,
          valueStart,
          valueEnd: cursor,
          totalEnd: cursor + 2,
          bytes,
          children,
        }
      }
      const child = parseAsn1Tlv(bytes, cursor, limit)
      if (!child || child.totalEnd <= cursor) break
      children.push(child)
      cursor = child.totalEnd
    }
    return {
      tag,
      isConstructed,
      isIndefinite: true,
      headerStart,
      valueStart,
      valueEnd: cursor,
      totalEnd: cursor,
      bytes,
      children,
    }
  }

  let length = 0
  if ((lenByte & 0x80) === 0) {
    length = lenByte
  } else {
    const numOctets = lenByte & 0x7f
    if (numOctets === 0 || numOctets > 6 || offset + numOctets > limit) return null
    for (let i = 0; i < numOctets; i += 1) {
      length = length * 256 + bytes[offset++]
    }
  }

  const valueStart = offset
  const valueEnd = Math.min(limit, valueStart + length)
  const children: Asn1TlvNode[] = []

  if (isConstructed) {
    let cursor = valueStart
    while (cursor < valueEnd) {
      const child = parseAsn1Tlv(bytes, cursor, valueEnd)
      if (!child || child.totalEnd <= cursor) break
      children.push(child)
      cursor = child.totalEnd
    }
  }

  return {
    tag,
    isConstructed,
    isIndefinite: false,
    headerStart,
    valueStart,
    valueEnd,
    totalEnd: valueEnd,
    bytes,
    children,
  }
}

function decodeOid(bytes: Uint8Array, start: number, end: number): string {
  if (start >= end) return ''
  const first = bytes[start]
  const arcs: number[] = [Math.floor(first / 40), first % 40]
  let val = 0
  for (let i = start + 1; i < end; i += 1) {
    const b = bytes[i]
    val = val * 128 + (b & 0x7f)
    if ((b & 0x80) === 0) {
      arcs.push(val)
      val = 0
    }
  }
  return arcs.join('.')
}

function decodeAsn1String(node: Asn1TlvNode): string {
  const slice = node.bytes.subarray(node.valueStart, node.valueEnd)
  if (node.tag === 0x1e) {
    // BMPString (UTF-16BE / UCS-2)
    let out = ''
    for (let i = 0; i + 1 < slice.length; i += 2) {
      out += String.fromCharCode((slice[i] << 8) | slice[i + 1])
    }
    return out.trim()
  }
  if (node.tag === 0x14) {
    // T61String / Latin-1
    try {
      return new TextDecoder('iso-8859-1').decode(slice).trim()
    } catch {
      let out = ''
      for (let i = 0; i < slice.length; i += 1) out += String.fromCharCode(slice[i])
      return out.trim()
    }
  }
  // UTF8String (0x0C), PrintableString (0x13), IA5String (0x16), fallback UTF-8
  try {
    return new TextDecoder('utf-8').decode(slice).trim()
  } catch {
    let out = ''
    for (let i = 0; i < slice.length; i += 1) out += String.fromCharCode(slice[i])
    return out.trim()
  }
}

function decodeAsn1Time(node: Asn1TlvNode): Date | null {
  const raw = decodeAsn1String(node)
  if (!raw) return null

  if (node.tag === 0x17) {
    // UTCTime: YYMMDDHHMMSSZ (or YYMMDDHHMMZ)
    const m = raw.match(/^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z?$/)
    if (!m) return null
    const yy = Number(m[1])
    const year = yy >= 50 ? 1900 + yy : 2000 + yy
    const month = Number(m[2]) - 1
    const day = Number(m[3])
    const hour = Number(m[4])
    const minute = Number(m[5])
    const second = Number(m[6] || '0')
    return new Date(Date.UTC(year, month, day, hour, minute, second))
  }

  if (node.tag === 0x18) {
    // GeneralizedTime: YYYYMMDDHHMMSSZ
    const m = raw.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?/)
    if (!m) return null
    return new Date(
      Date.UTC(
        Number(m[1]),
        Number(m[2]) - 1,
        Number(m[3]),
        Number(m[4]),
        Number(m[5]),
        Number(m[6] || '0')
      )
    )
  }

  return null
}

function extractNameAttributesFromAsn1(nameNode: Asn1TlvNode): Record<string, string[]> {
  const attrs: Record<string, string[]> = {}
  for (const rdnSet of nameNode.children) {
    if (rdnSet.tag !== 0x31) continue
    for (const atv of rdnSet.children) {
      if (atv.tag !== 0x30 || atv.children.length < 2) continue
      const oidNode = atv.children[0]
      const valNode = atv.children[1]
      if (oidNode.tag !== 0x06) continue
      const oid = decodeOid(oidNode.bytes, oidNode.valueStart, oidNode.valueEnd)
      const value = decodeAsn1String(valNode)
      if (oid && value) {
        if (!attrs[oid]) attrs[oid] = []
        attrs[oid].push(value)
      }
    }
  }
  return attrs
}

function firstAttr(attrs: Record<string, string[]>, oids: string[]): string {
  for (const oid of oids) {
    if (attrs[oid]?.length) return attrs[oid][0]
  }
  return ''
}

function cleanSerialPrefixForNif(raw: string): string {
  return raw
    .replace(/^\s*(IDCES-|NIF\s*:?\s*|DNI\s*:?\s*)/i, '')
    .trim()
}

interface ParsedDerCertificate {
  identity: ExtractedCertificateIdentity
  isSelfSigned: boolean
}

function parseX509CertificateNode(
  certNode: Asn1TlvNode,
  now: Date = new Date()
): ParsedDerCertificate | null {
  if (certNode.tag !== 0x30 || certNode.children.length < 1) return null
  const tbs = certNode.children[0]
  if (tbs.tag !== 0x30 || tbs.children.length < 5) return null

  let idx = 0
  // Optional [0] EXPLICIT version
  if (tbs.children[idx]?.tag === 0xa0) {
    idx += 1
  }

  const serialNode = tbs.children[idx++]
  const _sigAlgNode = tbs.children[idx++]
  const issuerNode = tbs.children[idx++]
  const validityNode = tbs.children[idx++]
  const subjectNode = tbs.children[idx++]

  if (
    !serialNode ||
    serialNode.tag !== 0x02 ||
    !_sigAlgNode ||
    !issuerNode ||
    issuerNode.tag !== 0x30 ||
    !validityNode ||
    validityNode.tag !== 0x30 ||
    !subjectNode ||
    subjectNode.tag !== 0x30
  ) {
    return null
  }

  const serialHex = bytesToHexUpper(
    serialNode.bytes.subarray(serialNode.valueStart, serialNode.valueEnd)
  )
  const issuerAttrs = extractNameAttributesFromAsn1(issuerNode)
  const subjectAttrs = extractNameAttributesFromAsn1(subjectNode)

  const notBeforeNode = validityNode.children[0]
  const notAfterNode = validityNode.children[1]
  const notBefore = notBeforeNode ? decodeAsn1Time(notBeforeNode) : null
  const notAfter = notAfterNode ? decodeAsn1Time(notAfterNode) : null

  if (notBefore && now < notBefore) {
    throw new Error('El certificado digital aún no es válido (fecha de inicio futura).')
  }
  if (notAfter && now > notAfter) {
    throw new Error('El certificado digital está caducado.')
  }

  const cn = firstAttr(subjectAttrs, ['2.5.4.3'])
  const surname = firstAttr(subjectAttrs, ['2.5.4.4'])
  const givenName = firstAttr(subjectAttrs, ['2.5.4.42'])
  const serialAttr = firstAttr(subjectAttrs, ['2.5.4.5'])
  const orgIdAttr = firstAttr(subjectAttrs, ['2.5.4.97'])

  const cleanedSerial = cleanSerialPrefixForNif(serialAttr)
  const nif =
    extractNifFromText(serialAttr) ||
    extractNifFromText(cleanedSerial) ||
    extractNifFromText(cn) ||
    extractNifFromText(orgIdAttr) ||
    'NO-ESPECIFICADO'

  // Validación mínima de integridad: subject (CN o NIF o nombre) y serialNumber no vacíos
  if (!serialHex || (!cn && nif === 'NO-ESPECIFICADO' && !givenName && !surname)) {
    return null
  }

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

  if (!fullName) {
    fullName = cn || 'Titular certificado'
  }

  const issuer =
    firstAttr(issuerAttrs, ['2.5.4.3']) ||
    firstAttr(issuerAttrs, ['2.5.4.10']) ||
    firstAttr(issuerAttrs, ['2.5.4.11']) ||
    'Autoridad Certificadora'

  const subjectHex = bytesToHexUpper(
    subjectNode.bytes.subarray(subjectNode.valueStart, subjectNode.valueEnd)
  )
  const issuerHex = bytesToHexUpper(
    issuerNode.bytes.subarray(issuerNode.valueStart, issuerNode.valueEnd)
  )

  return {
    identity: {
      fullName,
      nif,
      issuer,
      serialNumber: serialHex,
      validFrom: notBefore ? notBefore.toISOString() : '',
      validTo: notAfter ? notAfter.toISOString() : '',
    },
    isSelfSigned: subjectHex === issuerHex,
  }
}

/**
 * Extractor ASN.1/DER/BER directo para certificados X.509 (incluyendo ECDSA y RSA-PSS).
 */
export function extractIdentityFromX509Der(
  derBytes: Uint8Array,
  now: Date = new Date()
): ExtractedCertificateIdentity | null {
  const root = parseAsn1Tlv(derBytes, 0, derBytes.length)
  if (!root) return null
  const parsed = parseX509CertificateNode(root, now)
  return parsed ? parsed.identity : null
}

/**
 * Extractor ASN.1/DER/BER directo para envoltorios PKCS#7 / CMS SignedData (OID 1.2.840.113549.1.7.2).
 */
export function extractLeafIdentityFromPkcs7Der(
  derBytes: Uint8Array,
  now: Date = new Date()
): ExtractedCertificateIdentity | null {
  const root = parseAsn1Tlv(derBytes, 0, derBytes.length)
  if (!root || root.tag !== 0x30 || root.children.length < 2) return null

  const contentTypeNode = root.children[0]
  if (contentTypeNode.tag !== 0x06) return null
  const oid = decodeOid(contentTypeNode.bytes, contentTypeNode.valueStart, contentTypeNode.valueEnd)
  if (oid !== '1.2.840.113549.1.7.2') return null

  const contentWrapper = root.children[1]
  if (contentWrapper.tag !== 0xa0 || contentWrapper.children.length < 1) return null

  const signedData = contentWrapper.children[0]
  if (signedData.tag !== 0x30) return null

  // Buscar campo opcional [0] certificates (0xA0) antes de [1] crls o signerInfos (0x31)
  const certsContainer = signedData.children.find((child) => child.tag === 0xa0)
  if (!certsContainer) return null

  let leafIdentity: ExtractedCertificateIdentity | null = null
  let fallbackIdentity: ExtractedCertificateIdentity | null = null

  for (const child of certsContainer.children) {
    if (child.tag !== 0x30) continue
    const parsed = parseX509CertificateNode(child, now)
    if (!parsed) continue
    if (!parsed.isSelfSigned) {
      if (!leafIdentity) leafIdentity = parsed.identity
    } else if (!fallbackIdentity) {
      fallbackIdentity = parsed.identity
    }
  }

  return leafIdentity || fallbackIdentity
}

/**
 * Decodifica la respuesta de AutoFirma (<cert_b64>|<cms_b64> o paquete CMS/X.509 único,
 * incluyendo cadenas DER concatenadas de Android KeyChain) y extrae el certificado X.509 del titular.
 */
export async function parseAutoFirmaSignature(
  rawDat: string,
  canonicalPayload: string,
  now: Date = new Date()
): Promise<DigitalSignatureResult> {
  const normalizedRaw = String(rawDat || '').trim().replace(/%7C/gi, '|')
  const segments = normalizedRaw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)

  if (segments.length === 0) {
    throw new Error('AutoFirma devolvió una respuesta vacía sin certificado ni firma.')
  }

  let signerCert: forge.pki.Certificate | undefined
  let fallbackCert: forge.pki.Certificate | undefined
  let rawSignerIdentity: ExtractedCertificateIdentity | null = null
  let rawFallbackIdentity: ExtractedCertificateIdentity | null = null
  let signatureB64 = ''
  const certificateSegments: string[] = []
  const diagnostics: string[] = []

  for (const segment of segments) {
    let derBytes = ''
    try {
      derBytes = decodeAutoFirmaSegment(segment)
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : String(err)
      diagnostics.push(`len=${segment.length} base64_err=${detail}`)
      continue
    }

    diagnostics.push(`len=${derBytes.length} hex=${toHexPreview(derBytes)}`)
    // Base64 estándar y limpio a partir de los bytes leídos: AutoFirma en Android puede
    // devolver caracteres que forge tolera pero el servidor (atob) no.
    const stdB64 = forge.util.encode64(derBytes)
    const derUint8 = binaryStringToUint8Array(derBytes)

    // 1. Intentar parsear como certificado X.509 (modo no estricto para tolerar cadenas DER concatenadas en Android)
    let parsedAsCert = false
    try {
      const certAsn1 = forge.asn1.fromDer(derBytes, false)
      const cert = forge.pki.certificateFromAsn1(certAsn1)
      parsedAsCert = true
      certificateSegments.push(stdB64)
      if (!isCaCertificate(cert)) {
        if (!signerCert) signerCert = cert
      } else if (!fallbackCert) {
        fallbackCert = cert
      }
    } catch {
      // Fallback ASN.1/DER/BER directo para certificados ECDSA / RSA-PSS no soportados por forge
      const directCertIdentity = extractIdentityFromX509Der(derUint8, now)
      if (directCertIdentity) {
        parsedAsCert = true
        certificateSegments.push(stdB64)
        if (!rawSignerIdentity) rawSignerIdentity = directCertIdentity
      }
    }

    // 2. Intentar parsear como paquete PKCS#7 / CMS (modo no estricto)
    let parsedAsPkcs7 = false
    try {
      const cmsAsn1 = forge.asn1.fromDer(derBytes, false)
      const p7 = forge.pkcs7.messageFromAsn1(cmsAsn1) as forge.pkcs7.PkcsSignedData
      parsedAsPkcs7 = true
      signatureB64 = stdB64
      const certs = (p7 as unknown as { certificates?: forge.pki.Certificate[] }).certificates || []
      for (const c of certs) {
        if (!isCaCertificate(c)) {
          if (!signerCert) signerCert = c
        } else if (!fallbackCert) {
          fallbackCert = c
        }
      }
    } catch {
      // Fallback ASN.1/DER/BER directo para PKCS#7 / CMS con certificados ECDSA o BER indefinido
      const directPkcs7Identity = extractLeafIdentityFromPkcs7Der(derUint8, now)
      if (directPkcs7Identity) {
        parsedAsPkcs7 = true
        signatureB64 = stdB64
        if (!rawFallbackIdentity) rawFallbackIdentity = directPkcs7Identity
      }
    }

    // Si es el segmento de firma (no certificado) y aún no hay signatureB64, conservarlo
    if (!parsedAsCert && (parsedAsPkcs7 || !signatureB64)) {
      signatureB64 = stdB64
    }
  }

  const chosenCert = signerCert || fallbackCert
  const identity = chosenCert
    ? extractIdentityFromX509Cert(chosenCert, now)
    : rawSignerIdentity || rawFallbackIdentity

  if (!identity) {
    throw new Error(
      `No se pudo extraer ningún certificado X.509 válido de AutoFirma (${diagnostics.join('; ')}).`
    )
  }

  if (!signatureB64) {
    signatureB64 = forge.util.encode64(decodeAutoFirmaSegment(segments[segments.length - 1]))
  }

  const payloadSha256 = await computeSha256Hex(canonicalPayload)

  return {
    method: 'autofirma',
    identity,
    signatureB64,
    payloadSha256,
    signedAtIso: now.toISOString(),
    canonicalPayload,
    certificatesB64: certificateSegments.filter((c) => c !== signatureB64).slice(0, 6),
  }
}

export const decodeCmsSignatureAndExtractIdentity = parseAutoFirmaSignature

/**
 * Realiza polling contra autofirma-relay hasta recibir la firma CMS, un error SAF_... o agotar el timeout.
 */
export async function pollAutoFirmaRelay(params: {
  opId: string
  canonicalPayload: string
  relayUrl?: string
  timeoutMs?: number
  pollIntervalMs?: number
  signal?: AbortSignal
}): Promise<DigitalSignatureResult> {
  const relay = params.relayUrl || getAutoFirmaRelayUrl()
  const timeoutMs = params.timeoutMs ?? 90_000
  const pollIntervalMs = params.pollIntervalMs ?? 1500
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    if (params.signal?.aborted) {
      throw new Error('Espera de firma en AutoFirma cancelada por el usuario.')
    }

    try {
      const res = await fetch(`${relay}?op=get&id=${encodeURIComponent(params.opId)}`, {
        method: 'GET',
        signal: params.signal,
      })

      if (res.ok) {
        const text = (await res.text()).trim()
        if (text && text !== 'NO_DATA') {
          if (text.startsWith('SAF_04') || text.startsWith('SAF_09')) {
            throw new Error(`Operación cancelada en AutoFirma (${text}).`)
          }
          if (text.startsWith('SAF_') || text.startsWith('ERR_')) {
            throw new Error(`AutoFirma devolvió un error (${text}).`)
          }
          return await decodeCmsSignatureAndExtractIdentity(text, params.canonicalPayload)
        }
      }
    } catch (err: unknown) {
      if (params.signal?.aborted) {
        throw new Error('Espera de firma en AutoFirma cancelada por el usuario.')
      }
      if (err instanceof Error && (err.message.includes('AutoFirma') || err.message.includes('CMS'))) {
        throw err
      }
    }

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        params.signal?.removeEventListener('abort', onAbort)
        resolve()
      }, pollIntervalMs)

      function onAbort() {
        clearTimeout(timer)
        reject(new Error('Espera de firma en AutoFirma cancelada por el usuario.'))
      }

      params.signal?.addEventListener('abort', onAbort, { once: true })
    })
  }

  throw new Error(
    'No se recibió respuesta de AutoFirma en 90 segundos. Verifica que tienes AutoFirma instalada o usa la pestaña "Archivo .p12 / .pfx".'
  )
}
