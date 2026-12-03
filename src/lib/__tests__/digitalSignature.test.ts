import test from 'node:test'
import assert from 'node:assert/strict'
import forge from 'node-forge'
import {
  decodeAutoFirmaSegment,
  extractIdentityFromX509Der,
  extractLeafIdentityFromPkcs7Der,
  parseAutoFirmaSignature,
} from '../digitalSignature.ts'

function buildEcdsaCertificateDer(): Uint8Array {
  const asn1 = forge.asn1
  const now = new Date()
  const notBefore = new Date(now.getTime() - 86400_000)
  const notAfter = new Date(now.getTime() + 365 * 86400_000)

  const makeAttr = (oid: string, value: string) =>
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, [
      asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.OID, false, asn1.oidToDer(oid).getBytes()),
        asn1.create(asn1.Class.UNIVERSAL, asn1.Type.UTF8, false, forge.util.encodeUtf8(value)),
      ]),
    ])

  const issuerName = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    makeAttr('2.5.4.3', 'AC FNMT Usuarios'),
    makeAttr('2.5.4.10', 'FNMT-RCM'),
  ])

  const subjectName = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    makeAttr('2.5.4.3', 'MARIA LOPEZ GARCIA - 12345678Z'),
    makeAttr('2.5.4.5', 'IDCES-12345678Z'),
    makeAttr('2.5.4.42', 'MARIA'),
    makeAttr('2.5.4.4', 'LOPEZ GARCIA'),
  ])

  const validity = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.UTCTIME, false, asn1.dateToUtcTime(notBefore)),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.UTCTIME, false, asn1.dateToUtcTime(notAfter)),
  ])

  // OID de clave publica ECDSA (1.2.840.10045.2.1) + curva P-256 (1.2.840.10045.3.1.7)
  // que provoca error en forge.pki.certificateFromAsn1()
  const ecSpki = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
      asn1.create(
        asn1.Class.UNIVERSAL,
        asn1.Type.OID,
        false,
        asn1.oidToDer('1.2.840.10045.2.1').getBytes()
      ),
      asn1.create(
        asn1.Class.UNIVERSAL,
        asn1.Type.OID,
        false,
        asn1.oidToDer('1.2.840.10045.3.1.7').getBytes()
      ),
    ]),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.BITSTRING, false, '\x00\x04' + 'A'.repeat(64)),
  ])

  // Algoritmo de firma ecdsa-with-SHA256 (1.2.840.10045.4.3.2)
  const sigAlg = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(
      asn1.Class.UNIVERSAL,
      asn1.Type.OID,
      false,
      asn1.oidToDer('1.2.840.10045.4.3.2').getBytes()
    ),
  ])

  const tbs = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [
      asn1.create(asn1.Class.UNIVERSAL, asn1.Type.INTEGER, false, '\x02'),
    ]),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.INTEGER, false, '\x4A\xBC\x12\x34'),
    sigAlg,
    issuerName,
    validity,
    subjectName,
    ecSpki,
  ])

  const certAsn1 = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    tbs,
    sigAlg,
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.BITSTRING, false, '\x00\x30\x06\x02\x01\x01\x02\x01\x01'),
  ])

  const derStr = asn1.toDer(certAsn1).getBytes()
  const out = new Uint8Array(derStr.length)
  for (let i = 0; i < derStr.length; i += 1) {
    out[i] = derStr.charCodeAt(i) & 0xff
  }
  return out
}

function buildPkcs7WithCertDer(certDer: Uint8Array): Uint8Array {
  const asn1 = forge.asn1
  let certBin = ''
  for (let i = 0; i < certDer.length; i += 1) {
    certBin += String.fromCharCode(certDer[i])
  }
  const certAsn1 = asn1.fromDer(certBin)

  const signedData = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.INTEGER, false, '\x01'),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, []),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
      asn1.create(
        asn1.Class.UNIVERSAL,
        asn1.Type.OID,
        false,
        asn1.oidToDer('1.2.840.113549.1.7.1').getBytes()
      ),
    ]),
    asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [certAsn1]),
    asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, []),
  ])

  const contentInfo = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SEQUENCE, true, [
    asn1.create(
      asn1.Class.UNIVERSAL,
      asn1.Type.OID,
      false,
      asn1.oidToDer('1.2.840.113549.1.7.2').getBytes()
    ),
    asn1.create(asn1.Class.CONTEXT_SPECIFIC, 0, true, [signedData]),
  ])

  const derStr = asn1.toDer(contentInfo).getBytes()
  const out = new Uint8Array(derStr.length)
  for (let i = 0; i < derStr.length; i += 1) {
    out[i] = derStr.charCodeAt(i) & 0xff
  }
  return out
}

test('extractIdentityFromX509Der - extrae titular, NIF IDCES, emisor, vigencia y serie de certificado ECDSA', () => {
  const certDer = buildEcdsaCertificateDer()
  const identity = extractIdentityFromX509Der(certDer)

  assert.ok(identity, 'Debe extraer identidad desde certificado ECDSA sin lanzar error')
  assert.equal(identity.fullName, 'MARIA LOPEZ GARCIA')
  assert.equal(identity.nif, '12345678Z')
  assert.equal(identity.issuer, 'AC FNMT Usuarios')
  assert.equal(identity.serialNumber, '4ABC1234')
  assert.ok(identity.validFrom.length > 0 && identity.validTo.length > 0)
})

test('extractLeafIdentityFromPkcs7Der y parseAutoFirmaSignature - extraen certificado ECDSA desde PKCS#7 SignedData', async () => {
  const certDer = buildEcdsaCertificateDer()
  const pkcs7Der = buildPkcs7WithCertDer(certDer)

  const direct = extractLeafIdentityFromPkcs7Der(pkcs7Der)
  assert.ok(direct, 'Debe extraer certificado hoja desde PKCS#7 SignedData')
  assert.equal(direct.nif, '12345678Z')
  assert.equal(direct.serialNumber, '4ABC1234')

  const pkcs7B64 = Buffer.from(pkcs7Der).toString('base64')
  const parsed = await parseAutoFirmaSignature(pkcs7B64, '{"ticket":"05234"}')
  assert.equal(parsed.method, 'autofirma')
  assert.equal(parsed.identity.fullName, 'MARIA LOPEZ GARCIA')
  assert.equal(parsed.identity.nif, '12345678Z')
  assert.equal(parsed.identity.serialNumber, '4ABC1234')
})

test('parseAutoFirmaSignature - Android «cert|cms» con escapes de URL: envía base64 estándar y limpio', async () => {
  const certDer = buildEcdsaCertificateDer()
  const pkcs7Der = buildPkcs7WithCertDer(certDer)
  const certB64 = Buffer.from(certDer).toString('base64')
  const cmsB64 = Buffer.from(pkcs7Der).toString('base64')
  // Certificado con escapes de URL y saltos de línea; CMS en base64 URL-safe sin relleno
  const raw = `${encodeURIComponent(certB64).replace(/(.{40})/g, '$1\n')}|${cmsB64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')}`
  const parsed = await parseAutoFirmaSignature(raw, '{"ticket":"05234"}')
  assert.equal(parsed.identity.nif, '12345678Z')
  assert.equal(parsed.signatureB64, cmsB64)
  assert.ok(parsed.certificatesB64 && parsed.certificatesB64.length === 1)
  assert.equal(parsed.certificatesB64[0], certB64)
  assert.match(parsed.certificatesB64[0], /^[A-Za-z0-9+/]+=*$/)
})

test('decodeAutoFirmaSegment - bloques concatenados con relleno y saltos de línea', () => {
  const a = Buffer.from([1, 2]).toString('base64')
  const b = Buffer.from([3, 4, 5, 6]).toString('base64')
  const bin = decodeAutoFirmaSegment(`${a}\n${encodeURIComponent(b)}`)
  assert.deepEqual(Array.from(bin, (c) => c.charCodeAt(0)), [1, 2, 3, 4, 5, 6])
})
