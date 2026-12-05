import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDrawsSummary,
  buildSharedSummary,
  isDrawHeld,
  isSharedListItem,
  percentOf,
} from '../listSummaries.ts'

const ME = 'me'
const NOW = new Date('2026-12-05T12:00:00Z')

const ticket = (id: string, overrides: Partial<{ draw_date: string; status: string; last_checked_at: string | null; prize_amount_cents: number }> = {}) => ({
  id,
  status: 'PENDIENTE',
  draw_date: '2026-12-22',
  last_checked_at: null,
  prize_amount_cents: 0,
  ...overrides,
})

test('isSharedListItem: participaciones recibidas y décimos propios repartidos o con invitación', () => {
  const shares = [
    { ticket_id: 'own-shared', user_id: 'ana', role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { ticket_id: 'own-renounced', user_id: 'luis', role: 'PARTICIPANTE', status: 'RENUNCIADA' },
  ]
  const invites = new Set(['own-invited'])
  assert.equal(isSharedListItem({ ticket: ticket('received'), isOwner: false }, shares, invites), true)
  assert.equal(isSharedListItem({ ticket: ticket('own-shared'), isOwner: true }, shares, invites), true)
  assert.equal(isSharedListItem({ ticket: ticket('own-invited'), isOwner: true }, shares, invites), true)
  assert.equal(isSharedListItem({ ticket: ticket('own-renounced'), isOwner: true }, shares, invites), false)
  assert.equal(isSharedListItem({ ticket: ticket('solo'), isOwner: true }, shares, invites), false)
})

test('buildDrawsSummary: cuenta sorteados (comprobados o con fecha pasada) sobre el total', () => {
  const items = [
    { ticket: ticket('future'), isOwner: true },
    { ticket: ticket('past', { draw_date: '2026-11-01' }), isOwner: true },
    { ticket: ticket('checked', { last_checked_at: '2026-12-01T10:00:00Z' }), isOwner: false },
    { ticket: ticket('today', { draw_date: '2026-12-05' }), isOwner: true },
  ]
  assert.equal(isDrawHeld(items[3].ticket, NOW), false, 'el sorteo de hoy aún puede estar en curso')
  assert.deepEqual(buildDrawsSummary(items, NOW), { heldCount: 2, totalCount: 4, heldPercent: 50 })
  assert.deepEqual(buildDrawsSummary([], NOW), { heldCount: 0, totalCount: 0, heldPercent: 0 })
})

test('buildSharedSummary: personas distintas y décimos aceptados por todos', () => {
  const items = [
    { ticket: ticket('t1'), isOwner: true },
    { ticket: ticket('t2'), isOwner: true },
    { ticket: ticket('t3'), isOwner: false },
    { ticket: ticket('t4'), isOwner: true },
  ]
  const shares = [
    { ticket_id: 't1', user_id: ME, role: 'PROPIETARIO', status: 'ACEPTADA' },
    { ticket_id: 't1', user_id: 'ana', role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { ticket_id: 't2', user_id: ME, role: 'PROPIETARIO', status: 'ACEPTADA' },
    { ticket_id: 't2', user_id: 'ana', role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { ticket_id: 't2', user_id: 'luis', role: 'PARTICIPANTE', status: 'PENDIENTE' },
    { ticket_id: 't3', user_id: 'eva', role: 'PROPIETARIO', status: 'ACEPTADA' },
    { ticket_id: 't3', user_id: ME, role: 'PARTICIPANTE', status: 'ACEPTADA' },
    { ticket_id: 't4', user_id: ME, role: 'PROPIETARIO', status: 'ACEPTADA' },
    { ticket_id: 't4', user_id: 'pepe', role: 'PARTICIPANTE', status: 'RENUNCIADA' },
  ]
  const summary = buildSharedSummary(items, shares, new Set(['t4']), ME)
  // ana (2 veces) y eva cuentan una vez cada una; luis está pendiente y pepe renunció
  assert.equal(summary.peopleCount, 2)
  // t1 y t3 aceptados por todos; t2 tiene una pendiente y t4 una invitación sin responder
  assert.equal(summary.acceptedCount, 2)
  assert.equal(summary.sharedCount, 4)
  assert.equal(summary.acceptedPercent, 50)
})

test('percentOf: acotado a 0-100 y sin dividir por cero', () => {
  assert.equal(percentOf(1, 3), 33)
  assert.equal(percentOf(5, 0), 0)
  assert.equal(percentOf(7, 5), 100)
})
