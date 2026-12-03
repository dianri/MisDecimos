import test from 'node:test'
import assert from 'node:assert/strict'
import forge from 'node-forge'
import {
  base64ToBytes,
  caIssuersUrl,
  candidatePayloadEncodings,
  decodeExtraCertificates,
  parseCertificate,
  verifyCmsSignature,
} from '../../../supabase/functions/verify-signature/verifyCms.ts'

type Keys = forge.pki.rsa.KeyPair

const keyCache: Keys[] = []
function keys(i: number): Keys {
  while (keyCache.length <= i) keyCache.push(forge.pki.rsa.generateKeyPair({ bits: 1024, e: 0x10001 }))
  return keyCache[i]
}

function makeCert(opts: {
  subject: forge.pki.CertificateField[]
  issuer: forge.pki.CertificateField[]
  publicKey: forge.pki.PublicKey
  signKey: forge.pki.PrivateKey
  serial: string
  ca: boolean
  notBefore?: Date
  notAfter?: Date
  aiaUrl?: string
}): forge.pki.Certificate {
  const cert = forge.pki.createCertificate()
  cert.publicKey = opts.publicKey
  cert.serialNumber = opts.serial
  cert.validity.notBefore = opts.notBefore ?? new Date(Date.now() - 86_400_000)
  cert.validity.notAfter = opts.notAfter ?? new Date(Date.now() + 365 * 86_400_000)
  cert.setSubject(opts.subject)
  cert.setIssuer(opts.issuer)
  const exts: Record<string, unknown>[] = [
    { name: 'basicConstraints', cA: opts.ca, critical: true },
    { name: 'keyUsage', keyCertSign: opts.ca, cRLSign: opts.ca, digitalSignature: true, nonRepudiation: !opts.ca },
  ]
  if (opts.aiaUrl) {
    // authorityInfoAccess con caIssuers (OID 1.3.6.1.5.5.7.48.2) → URL
    const aia = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OID,
          false,
          forge.asn1.oidToDer('1.3.6.1.5.5.7.48.2').getBytes()
        ),
        forge.asn1.create(forge.asn1.Class.CONTEXT_SPECIFIC, 6, false, opts.aiaUrl),
      ]),
    ])
    exts.push({ id: '1.3.6.1.5.5.7.1.1', value: forge.asn1.toDer(aia).getBytes() })
  }
  cert.setExtensions(exts)
  cert.sign(opts.signKey as forge.pki.rsa.PrivateKey, forge.md.sha256.create())
  return cert
}

const ROOT_NAME = [{ shortName: 'CN', value: 'AC RAIZ PRUEBA' }, { shortName: 'O', value: 'PRUEBA' }]
const INT_NAME = [{ shortName: 'CN', value: 'AC USUARIOS PRUEBA' }, { shortName: 'O', value: 'PRUEBA' }]
const USER_NAME = [
  { shortName: 'CN', value: 'GARCIA LOPEZ ANA - 12345678Z' },
  { type: '2.5.4.5', value: 'IDCES-12345678Z' },
  { type: '2.5.4.42', value: 'ANA' },
  { type: '2.5.4.4', value: 'GARCIA LOPEZ' },
]

function chain(opts: { userNotAfter?: Date; aiaUrl?: string } = {}) {
  const root = makeCert({
    subject: ROOT_NAME, issuer: ROOT_NAME, publicKey: keys(0).publicKey, signKey: keys(0).privateKey, serial: '01', ca: true,
  })
  const inter = makeCert({
    subject: INT_NAME, issuer: ROOT_NAME, publicKey: keys(1).publicKey, signKey: keys(0).privateKey, serial: '02', ca: true,
  })
  const user = makeCert({
    subject: USER_NAME, issuer: INT_NAME, publicKey: keys(2).publicKey, signKey: keys(1).privateKey, serial: '0a1b2c', ca: false,
    notAfter: opts.userNotAfter, aiaUrl: opts.aiaUrl,
  })
  return { root, inter, user }
}

const der = (c: forge.pki.Certificate) =>
  Uint8Array.from(forge.asn1.toDer(forge.pki.certificateToAsn1(c)).getBytes(), (ch) => ch.charCodeAt(0))

/** Igual que signPayloadWithP12 de la app: CMS separado, SHA-256 y atributos firmados. */
function signLikeApp(payload: string, signer: forge.pki.Certificate, key: forge.pki.PrivateKey, extra: forge.pki.Certificate[] = []) {
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(payload, 'utf8')
  p7.addCertificate(signer)
  for (const c of extra) p7.addCertificate(c)
  p7.addSigner({
    key: key as forge.pki.rsa.PrivateKey,
    certificate: signer,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: new Date().toISOString() as unknown as string },
    ],
  })
  p7.sign({ detached: true })
  return forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes())
}

const PAYLOAD = JSON.stringify({ v: 1, eventType: 'CUSTODY_CERTIFIED', ticketId: 't1', actorUserId: 'u1', texto: 'décimo ñ' })

test('verifyCmsSignature - firma válida con intermedio incluido: devuelve la identidad del certificado', async () => {
  const { root, inter, user } = chain()
  const sig = signLikeApp(PAYLOAD, user, keys(2).privateKey, [inter])
  const r = await verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD, trustedRootsDer: [der(root)] })
  assert.equal(r.identity.nif, '12345678Z')
  assert.equal(r.identity.fullName, 'ANA GARCIA LOPEZ')
  assert.equal(r.identity.issuer, 'AC USUARIOS PRUEBA')
  assert.equal(r.identity.serialNumber, '0A1B2C')
  assert.match(r.payloadSha256, /^[0-9a-f]{64}$/)
  assert.ok(r.signedAtIso)
  assert.deepEqual(r.chain.slice(-1), ['AC RAIZ PRUEBA'])
})

test('verifyCmsSignature - descarga el intermedio por AIA solo desde dominios permitidos', async () => {
  const { root, inter, user } = chain({ aiaUrl: 'http://www.cert.fnmt.es/certs/ACUSU.crt' })
  const sig = signLikeApp(PAYLOAD, user, keys(2).privateKey)
  const fetched: string[] = []
  const r = await verifyCmsSignature({
    signatureB64: sig,
    payload: PAYLOAD,
    trustedRootsDer: [der(root)],
    fetchIssuer: async (url) => {
      fetched.push(url)
      return der(inter)
    },
  })
  assert.deepEqual(fetched, ['http://www.cert.fnmt.es/certs/ACUSU.crt'])
  assert.equal(r.identity.nif, '12345678Z')

  const evil = chain({ aiaUrl: 'http://169.254.169.254/latest/meta-data' })
  assert.equal(caIssuersUrl(parseCertificate(der(evil.user))!), null)
  await assert.rejects(
    verifyCmsSignature({
      signatureB64: signLikeApp(PAYLOAD, evil.user, keys(2).privateKey),
      payload: PAYLOAD,
      trustedRootsDer: [der(evil.root)],
      fetchIssuer: async () => {
        throw new Error('no debe descargar')
      },
    }),
    /UNTRUSTED|autoridad/
  )
})

test('verifyCmsSignature - el firmante puede llegar fuera del CMS (AutoFirma «cert|cms»)', async () => {
  const { root, inter, user } = chain()
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(PAYLOAD, 'utf8')
  p7.addSigner({
    key: keys(2).privateKey as forge.pki.rsa.PrivateKey,
    certificate: user,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
    ],
  })
  p7.sign({ detached: true })
  const sig = forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes())
  const r = await verifyCmsSignature({
    signatureB64: sig,
    payload: PAYLOAD,
    trustedRootsDer: [der(root)],
    // Cadena concatenada en un solo bloque, como la devuelve Android KeyChain
    extraCertificatesDer: [new Uint8Array([...der(user), ...der(inter)])],
  })
  assert.equal(r.identity.nif, '12345678Z')
})

test('verifyCmsSignature - rechaza documento alterado, raíz no admitida, certificado caducado y basura', async () => {
  const { root, inter, user } = chain()
  const sig = signLikeApp(PAYLOAD, user, keys(2).privateKey, [inter])

  await assert.rejects(
    verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD.replace('t1', 't2'), trustedRootsDer: [der(root)] }),
    (e: Error & { code?: string }) => e.code === 'BAD_SIGNATURE'
  )

  // Certificado autofirmado por un atacante con el mismo nombre de raíz pero otra clave
  const fakeRoot = makeCert({
    subject: ROOT_NAME, issuer: ROOT_NAME, publicKey: keys(3).publicKey, signKey: keys(3).privateKey, serial: '01', ca: true,
  })
  await assert.rejects(
    verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD, trustedRootsDer: [der(fakeRoot)] }),
    (e: Error & { code?: string }) => e.code === 'UNTRUSTED_ISSUER'
  )

  const expired = chain({ userNotAfter: new Date(Date.now() - 1000) })
  await assert.rejects(
    verifyCmsSignature({
      signatureB64: signLikeApp(PAYLOAD, expired.user, keys(2).privateKey, [expired.inter]),
      payload: PAYLOAD,
      trustedRootsDer: [der(expired.root)],
    }),
    (e: Error & { code?: string }) => e.code === 'CERT_EXPIRED'
  )

  await assert.rejects(
    verifyCmsSignature({ signatureB64: 'bm8gZXMgdW5hIGZpcm1h', payload: PAYLOAD, trustedRootsDer: [der(root)] }),
    (e: Error & { code?: string }) => e.code === 'BAD_FORMAT'
  )
})

test('verifyCmsSignature - un certificado de CA no puede firmar como persona', async () => {
  const { root, inter } = chain()
  const sig = signLikeApp(PAYLOAD, inter, keys(1).privateKey)
  await assert.rejects(
    verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD, trustedRootsDer: [der(root)] }),
    (e: Error & { code?: string }) => e.code === 'BAD_CERT'
  )
})

test('base64ToBytes - tolera el formato de AutoFirma en Android (escapes de URL, URL-safe y bloques concatenados)', () => {
  const bytes = new Uint8Array([0xfb, 0xff, 0x3e, 0x00, 0x10])
  const std = Buffer.from(bytes).toString('base64') // «+/8+ABA=»
  assert.deepEqual(Array.from(base64ToBytes(std)), Array.from(bytes))
  assert.deepEqual(Array.from(base64ToBytes(encodeURIComponent(std))), Array.from(bytes))
  assert.deepEqual(Array.from(base64ToBytes(std.replace(/\+/g, '-').replace(/\//g, '_'))), Array.from(bytes))
  assert.deepEqual(Array.from(base64ToBytes(`${std.slice(0, 4)}\n${std.slice(4)}`)), Array.from(bytes))
  // Dos bloques con su relleno, uno detrás de otro
  const a = Buffer.from([1, 2]).toString('base64')
  const b = Buffer.from([3, 4, 5, 6]).toString('base64')
  assert.deepEqual(Array.from(base64ToBytes(a + b)), [1, 2, 3, 4, 5, 6])
})

test('verifyCmsSignature - Android: certificados adjuntos con escapes y uno ilegible se aceptan', async () => {
  const { root, inter, user } = chain()
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(PAYLOAD, 'utf8')
  p7.addSigner({
    key: keys(2).privateKey as forge.pki.rsa.PrivateKey,
    certificate: user,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
    ],
  })
  p7.sign({ detached: true })
  const sig = forge.util.encode64(forge.asn1.toDer(p7.toAsn1()).getBytes())
  const userB64 = Buffer.from(der(user)).toString('base64')
  const interB64 = Buffer.from(der(inter)).toString('base64')
  const r = await verifyCmsSignature({
    signatureB64: sig,
    payload: PAYLOAD,
    trustedRootsDer: [der(root)],
    // Firmante con escapes de URL e intermedio concatenado tras su relleno; el último no es base64
    extraCertificatesDer: decodeExtraCertificates([encodeURIComponent(userB64 + interB64), '\u0000']),
  })
  assert.equal(r.identity.nif, '12345678Z')
})

/** Firma como AutoFirma Android: atributos firmados y, si se pide, documento embebido troceado (BER). */
function signAndroidStyle(
  content: string,
  opts: { implicit?: boolean; chunk?: number; encoding?: 'utf8' | 'raw' } = {}
) {
  const { inter, user } = chain()
  const p7 = forge.pkcs7.createSignedData()
  p7.content = forge.util.createBuffer(content, opts.encoding ?? 'utf8')
  p7.addCertificate(user)
  p7.addCertificate(inter)
  p7.addSigner({
    key: keys(2).privateKey as forge.pki.rsa.PrivateKey,
    certificate: user,
    digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
    ],
  })
  p7.sign({ detached: !opts.implicit })
  const asn = p7.toAsn1()
  if (opts.implicit && opts.chunk) {
    // ContentInfo > [0] > SignedData > encapContentInfo > [0] > OCTET STRING
    const encap = (asn.value as forge.asn1.Asn1[])[1].value[0] as forge.asn1.Asn1
    const eci = (encap.value as forge.asn1.Asn1[])[2]
    const wrapper = (eci.value as forge.asn1.Asn1[])[1]
    const octet = (wrapper.value as forge.asn1.Asn1[])[0]
    const bytes = octet.value as string
    const parts: forge.asn1.Asn1[] = []
    for (let i = 0; i < bytes.length; i += opts.chunk) {
      parts.push(forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OCTETSTRING, false, bytes.slice(i, i + opts.chunk)))
    }
    ;(wrapper.value as forge.asn1.Asn1[])[0] = forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.OCTETSTRING,
      true,
      parts
    )
  }
  return forge.util.encode64(forge.asn1.toDer(asn).getBytes())
}

test('verifyCmsSignature - Android: firma implícita con el documento embebido troceado (BER)', async () => {
  const { root } = chain()
  const sig = signAndroidStyle(PAYLOAD, { implicit: true, chunk: 16 })
  const r = await verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD, trustedRootsDer: [der(root)] })
  assert.equal(r.identity.nif, '12345678Z')
})

test('verifyCmsSignature - firma implícita de OTRO documento se rechaza aunque sea válida', async () => {
  const { root } = chain()
  const otro = PAYLOAD.replace('t1', 't2')
  for (const sig of [signAndroidStyle(otro, { implicit: true }), signAndroidStyle(otro, { implicit: true, chunk: 8 })]) {
    await assert.rejects(
      verifyCmsSignature({ signatureB64: sig, payload: PAYLOAD, trustedRootsDer: [der(root)] }),
      (e: Error & { code?: string }) => e.code === 'BAD_SIGNATURE'
    )
  }
})

test('verifyCmsSignature - Android: acepta la firma del base64 recibido en «dat» y la de Latin-1', async () => {
  const { root } = chain()
  const b64 = Buffer.from(PAYLOAD, 'utf8').toString('base64')
  const b64url = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const latin1 = Buffer.from(PAYLOAD, 'latin1').toString('binary')
  for (const content of [b64, b64url]) {
    const r = await verifyCmsSignature({ signatureB64: signAndroidStyle(content), payload: PAYLOAD, trustedRootsDer: [der(root)] })
    assert.equal(r.identity.nif, '12345678Z')
  }
  const r = await verifyCmsSignature({
    signatureB64: signAndroidStyle(latin1, { encoding: 'raw' }),
    payload: PAYLOAD,
    trustedRootsDer: [der(root)],
  })
  assert.equal(r.identity.nif, '12345678Z')
})

test('candidatePayloadEncodings - utf8 primero y sin duplicar Latin-1 en texto ASCII', () => {
  const ascii = candidatePayloadEncodings('{"a":1}').map((c) => c.label)
  assert.equal(ascii[0], 'utf8')
  assert.ok(!ascii.includes('latin1'))
  assert.ok(candidatePayloadEncodings('décimo').some((c) => c.label === 'latin1'))
})
