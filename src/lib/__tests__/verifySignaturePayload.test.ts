import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildCanonicalLegalPayload } from '../legalCustody.ts'
import {
  checkCanonicalPayload,
  generateVerificationCode,
  isValidCertificationPhotoPath,
} from '../../../supabase/functions/verify-signature/payloadChecks.ts'

const ticket = {
  id: '3d1680a6-190f-447e-90e9-79e04328a2ae',
  number: '12345',
  draw_date: '2026-12-22',
  draw_name: 'Sorteo Extraordinario de Navidad 2026',
  serie: null,
  fraccion: null,
  ticket_price: 20,
}
const uid = '28cce69a-d2f4-481e-8f8a-0c97eb4328f9'
const now = new Date('2026-12-03T12:00:00Z')

function payload(over: Partial<Parameters<typeof buildCanonicalLegalPayload>[0]> = {}) {
  return buildCanonicalLegalPayload({
    eventType: 'PARTICIPATION_SIGNED',
    ticketId: ticket.id,
    ticketNumber: ticket.number,
    drawDate: ticket.draw_date,
    drawName: ticket.draw_name,
    serie: ticket.serie,
    fraccion: ticket.fraccion,
    ticketPrice: ticket.ticket_price,
    photoSha256: 'a'.repeat(64),
    actorUserId: uid,
    sharePercentage: 33.33,
    timestampIso: '2026-12-03T11:50:00.000Z',
    ...over,
  })
}

const expected = {
  eventType: 'PARTICIPATION_SIGNED' as const,
  ticket,
  actorUserId: uid,
  sharePercentage: 33.33,
  photoSha256: 'a'.repeat(64),
  now,
}

test('checkCanonicalPayload - acepta el documento que genera la app para ese décimo, usuario y cuota', () => {
  assert.equal(checkCanonicalPayload(payload(), expected).ticketId, ticket.id)
})

test('checkCanonicalPayload - rechaza otro décimo, otro usuario, otro acto, otra cuota o documento caducado', () => {
  const bad: [string, string][] = [
    ['décimo', payload({ ticketId: '980ccd2f-5cda-4603-a904-1323208fddc2' })],
    ['usuario', payload({ actorUserId: '34e9641b-ffe1-407d-9069-afb0d8aa18fd' })],
    ['tipo de acto', payload({ eventType: 'PARTICIPATION_RENOUNCED' })],
    ['porcentaje', payload({ sharePercentage: 50 })],
    ['número', payload({ ticketNumber: '99999' })],
    ['foto', payload({ photoSha256: 'b'.repeat(64) })],
    ['caducado', payload({ timestampIso: '2026-12-03T08:00:00.000Z' })],
    ['futuro', payload({ timestampIso: '2026-12-03T13:00:00.000Z' })],
  ]
  for (const [label, p] of bad) {
    assert.throws(() => checkCanonicalPayload(p, expected), /no corresponde|caducado/, label)
  }
  assert.throws(() => checkCanonicalPayload('no es json', expected), /formato/)
  assert.throws(() => checkCanonicalPayload('x'.repeat(5000), expected), /largo/)
})

test('isValidCertificationPhotoPath y código de verificación', () => {
  assert.ok(isValidCertificationPhotoPath(`${uid}/${ticket.id}/anverso-1.jpg`, uid, ticket.id))
  assert.ok(!isValidCertificationPhotoPath(`otro/${ticket.id}/anverso-1.jpg`, uid, ticket.id))
  assert.ok(!isValidCertificationPhotoPath(`${uid}/${ticket.id}/../x.jpg`, uid, ticket.id))
  assert.match(generateVerificationCode(now), /^MD-2026-[0-9A-F]{4}-[0-9A-F]{4}$/)
})

test('la app ya no guarda firmas con certificado directamente: las envía a verify-signature', () => {
  const tab = readFileSync(resolve(process.cwd(), 'src/components/tickets/LegalCertificationTab.tsx'), 'utf8')
  assert.ok(!tab.includes("from('ticket_certifications').insert"))
  assert.ok(!/signature_b64:\s*sig/.test(tab))
  for (const ev of ['CUSTODY_CERTIFIED', 'PARTICIPATION_SIGNED', 'PARTICIPATION_RENOUNCED']) {
    assert.ok(tab.includes(`eventType: '${ev}'`), ev)
  }
  const svc = readFileSync(resolve(process.cwd(), 'src/services/digitalSignatureService.ts'), 'utf8')
  assert.ok(svc.includes("invokeEdgeFunction<VerifiedSignatureResponse>('verify-signature'"))
})
