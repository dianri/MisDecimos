import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildSignatureRows, computeSignedParties, hasHandwrittenPhoto } from '../signatureRows.ts'

const hw = (over: Record<string, unknown>) => ({
  id: 'hw',
  signer_role: 'participant',
  participation_id: null,
  full_name: 'Ana Pérez',
  nif: '12345678Z',
  signature_image_b64: 'data:image/png;base64,AAA',
  ...over,
})

test('buildSignatureRows - propietario primero, partícipes con sus firmas, renunciadas e invitaciones', () => {
  const rows = buildSignatureRows({
    ownerShare: { id: 'o', role: 'PROPIETARIO', percentage: 50, status: 'ACEPTADA', profiles: { display_name: 'Diana' } },
    participantShares: [
      { id: 'p1', role: 'PARTICIPANTE', percentage: 20, status: 'ACEPTADA', profiles: { display_name: 'Luis' } },
      { id: 'p2', role: 'PARTICIPANTE', percentage: 10, status: 'ACEPTADA', profiles: { display_name: 'Eva' } },
      { id: 'p3', role: 'PARTICIPANTE', percentage: 0, status: 'RENUNCIADA', profiles: { display_name: 'Leo' } },
      { id: 'p4', role: 'PARTICIPANTE', percentage: 10, status: 'ACEPTADA', profiles: { display_name: 'Sol' } },
    ],
    pendingInvites: [{ id: 'i1', percentage: 10, status: 'PENDIENTE', shared_at: '2026-12-03T10:00:00Z' }],
    certification: { custodian_name: 'DIANA RUIZ', custodian_nif: '11111111H' },
    handwrittenSignatures: [
      hw({ id: 'h0', signer_role: 'custodian', full_name: 'Diana a mano', nif: '1' }),
      hw({ id: 'h1', participation_id: 'p1' }),
      hw({ id: 'h3', participation_id: 'p3' }),
    ],
    digitalByShareId: new Map([['p2', { actor_name: 'EVA GIL', actor_nif: '22222222J' }]]),
  })

  assert.equal(rows.length, 6)
  const [owner, luis, eva, leo, sol, invite] = rows
  assert.equal(owner.kind, 'owner')
  assert.equal(owner.title, 'Propietario · Diana')
  // El certificado digital tiene precedencia en la identidad mostrada
  assert.equal(owner.detail, 'DIANA RUIZ · 11111111H')
  assert.ok(owner.hasDigital && owner.hasHandwritten && owner.handwrittenImage)
  assert.equal(owner.badgeLabel, 'Firmado')

  assert.ok(luis.hasHandwritten && !luis.hasDigital)
  assert.equal(luis.detail, 'Ana Pérez · 12345678Z')
  assert.equal(luis.badgeLabel, 'Firmada')

  assert.ok(eva.hasDigital && !eva.hasHandwritten && eva.handwrittenImage === null)
  assert.equal(eva.detail, 'EVA GIL · 22222222J')

  // Renunciada: sin etiquetas ni miniatura aunque firmara antes
  assert.equal(leo.badgeLabel, 'Renunciada')
  assert.ok(!leo.hasHandwritten && leo.handwrittenImage === null)

  assert.equal(sol.badgeLabel, 'Aceptada')
  assert.equal(sol.detail, 'Aceptada · sin firmar')

  assert.equal(invite.kind, 'invite')
  assert.equal(invite.badgeLabel, 'Enviada')
})

test('buildSignatureRows - propietario sin firmar y sin perfil', () => {
  const [owner] = buildSignatureRows({
    ownerShare: null,
    participantShares: [],
    pendingInvites: [],
    certification: null,
    handwrittenSignatures: [],
    digitalByShareId: new Map(),
  })
  assert.equal(owner.title, 'Propietario')
  assert.equal(owner.percentage, 100)
  assert.equal(owner.badgeLabel, 'Sin firmar')
})

test('hasHandwrittenPhoto - la foto guardada al escanear habilita la firma manuscrita', () => {
  assert.equal(hasHandwrittenPhoto({ sharedPhotoPath: 'u/t/anverso-scan-1-abc.jpg' }), true)
  assert.equal(hasHandwrittenPhoto({ reusablePhotoPath: 'u/t/hw.jpg' }), true)
  assert.equal(hasHandwrittenPhoto({}), false)
  const src = readFileSync(new URL('../../components/tickets/HandwrittenSignatureTab.tsx', import.meta.url), 'utf8')
  assert.match(src, /hasHandwrittenPhoto\(\{[\s\S]*sharedPhotoPath/)
})

test('Certificación - una sola sección «Firmas» (sin «Firmas manuscritas registradas» ni «Partícipes y Firmas»)', () => {
  const cert = readFileSync(new URL('../../components/tickets/LegalCertificationTab.tsx', import.meta.url), 'utf8')
  const hwTab = readFileSync(new URL('../../components/tickets/HandwrittenSignatureTab.tsx', import.meta.url), 'utf8')
  assert.match(cert, /Firmas \(\{signatureRows\.length\}\)/)
  assert.doesNotMatch(cert, /Partícipes y Firmas \(/)
  assert.doesNotMatch(hwTab, /Firmas manuscritas registradas/)
  // La sección va antes del botón del PDF
  assert.ok(cert.indexOf('Firmas ({signatureRows.length})') < cert.indexOf('Descargar Documento Legal (PDF)'))
})

test('computeSignedParties - escudo solo para quien ha firmado (manuscrita o certificado vigente)', () => {
  const r = computeSignedParties({
    hasCertification: false,
    legalEvents: [
      { event_type: 'PARTICIPATION_SIGNED', participation_id: 's1', signature_b64: 'x', cert_serial: '1' },
      { event_type: 'PARTICIPATION_SIGNED', participation_id: 's2', signature_b64: null, cert_serial: null },
      { event_type: 'PARTICIPATION_SIGNED', participation_id: 's3', signature_b64: 'x', cert_serial: '2' },
      { event_type: 'PARTICIPATION_RENOUNCED', participation_id: 's3' },
    ],
    handwrittenSignatures: [{ signer_role: 'participant', participation_id: 's4' }],
  })
  assert.equal(r.ownerSigned, false)
  assert.deepEqual([...r.signedShareIds].sort(), ['s1', 's4'])

  assert.equal(
    computeSignedParties({ hasCertification: true, legalEvents: [], handwrittenSignatures: [] }).ownerSigned,
    true
  )
  assert.equal(
    computeSignedParties({
      hasCertification: false,
      legalEvents: [],
      handwrittenSignatures: [{ signer_role: 'custodian', participation_id: null }],
    }).ownerSigned,
    true
  )
})
