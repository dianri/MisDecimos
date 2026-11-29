import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCustodySignedNotifications } from '../custodyNotifications.ts'

test('buildCustodySignedNotifications - construye alertas y ?tab=certification para digital y handwritten', () => {
  const ticket = {
    id: 'ticket-123',
    number: '05234',
    draw_name: 'Sorteo Extraordinario de Navidad',
  }
  const shares = [
    { user_id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA' },
    { user_id: 'part-1', role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { user_id: 'part-2', role: 'PARTICIPANTE', status: 'accepted' },
  ]

  const digital = buildCustodySignedNotifications({
    ticket,
    shares,
    signerUserId: 'owner-1',
    method: 'digital',
    verificationCode: 'MD-2026-ABCD-1234',
  })

  assert.equal(digital.length, 2)
  assert.equal(digital[0].user_id, 'part-1')
  assert.equal(digital[0].type, 'CUSTODY_CERTIFIED')
  assert.equal(digital[0].title, 'Décimo certificado digitalmente')
  assert.ok(digital[0].body.includes('certificado digital'))
  assert.ok(digital[0].body.includes('#05234'))
  assert.equal(digital[0].action_url, '/billetes/ticket-123?tab=certification')
  assert.deepEqual(digital[0].metadata, {
    ticket_id: 'ticket-123',
    tab: 'certification',
    signature_method: 'digital',
    verification_code: 'MD-2026-ABCD-1234',
  })

  const handwritten = buildCustodySignedNotifications({
    ticket,
    shares,
    signerUserId: 'owner-1',
    method: 'handwritten',
    verificationCode: 'HW-2026-9999',
  })

  assert.equal(handwritten.length, 2)
  assert.equal(handwritten[1].user_id, 'part-2')
  assert.equal(handwritten[1].title, 'Décimo firmado por el depositario')
  assert.ok(handwritten[1].body.includes('manuscrita'))
  assert.equal(handwritten[1].action_url, '/billetes/ticket-123?tab=certification')
  assert.equal(handwritten[1].metadata.signature_method, 'handwritten')
})

test('buildCustodySignedNotifications - excluye depositario, renunciadas/rechazadas/canceladas y deduplica', () => {
  const ticket = {
    id: 'ticket-999',
    number: '79432',
    draw_name: 'Sorteo Extraordinario de El Niño',
  }

  const shares = [
    { user_id: 'owner-1', role: 'PARTICIPANTE', status: 'ACEPTADA' }, // coincide con signerUserId
    { user_id: 'part-1', role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { user_id: 'part-1', role: 'PARTICIPANTE', status: 'ACEPTADA' }, // duplicado
    { user_id: 'part-2', role: 'PARTICIPANTE', status: 'RENUNCIADA' },
    { user_id: 'part-3', role: 'PARTICIPANTE', status: 'RECHAZADA' },
    { user_id: 'part-4', role: 'PARTICIPANTE', status: 'CANCELADA' },
    { user_id: 'part-5', role: 'PARTICIPANTE', status: 'PENDIENTE' },
  ]

  const result = buildCustodySignedNotifications({
    ticket,
    shares,
    signerUserId: 'owner-1',
    method: 'digital',
  })

  assert.equal(result.length, 1)
  assert.equal(result[0].user_id, 'part-1')
  assert.equal(result[0].metadata.verification_code, null)

  const emptyResult = buildCustodySignedNotifications({
    ticket,
    shares: [
      { user_id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA' },
      { user_id: 'part-2', role: 'PARTICIPANTE', status: 'RENUNCIADA' },
    ],
    signerUserId: 'owner-1',
    method: 'handwritten',
  })
  assert.deepEqual(emptyResult, [])
})
