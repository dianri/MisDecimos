import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  filterAuditEvents,
  resolveAuditEventMeta,
  resolveAuditTicketInfo,
  type AuditEventLike,
} from '../auditHelper.ts'

const SAMPLE_EVENTS: AuditEventLike[] = [
  {
    id: 'evt-1',
    action: 'TICKET_CREATED',
    ticket_id: 't-1',
    metadata: { ticket_number: '15257', draw_name: 'Lotería de Navidad', actor_name: 'Ana' },
    created_at: '2026-11-30T01:00:00Z',
    ticket: { id: 't-1', number: '15257', draw_name: 'Lotería de Navidad' },
    actor: { display_name: 'Ana', email: 'ana@example.com' },
  },
  {
    id: 'evt-2',
    action: 'TICKET_DELETED',
    ticket_id: null,
    metadata: { ticket_number: '99881', draw_name: 'El Niño', actor_name: 'Ana' },
    created_at: '2026-11-30T01:05:00Z',
    ticket: null,
    actor: { display_name: 'Ana', email: 'ana@example.com' },
  },
  {
    id: 'evt-3',
    action: 'SHARE_RENOUNCED',
    ticket_id: 't-1',
    percentage: 25,
    metadata: { ticket_number: '15257', draw_name: 'Lotería de Navidad', actor_name: 'Luis' },
    created_at: '2026-11-30T01:10:00Z',
    ticket: { id: 't-1', number: '15257', draw_name: 'Lotería de Navidad' },
    actor: { display_name: 'Luis', email: 'luis@example.com' },
  },
  {
    id: 'evt-4',
    action: 'CUSTODY_CERTIFIED',
    ticket_id: 't-1',
    metadata: {
      ticket_number: '15257',
      draw_name: 'Lotería de Navidad',
      verification_code: 'MD-2026-ABCD-1234',
    },
    created_at: '2026-11-30T01:15:00Z',
    ticket: { id: 't-1', number: '15257', draw_name: 'Lotería de Navidad' },
    actor: { display_name: 'Ana', email: 'ana@example.com' },
  },
  {
    id: 'evt-5',
    action: 'FUTURE_CUSTOM_ACTION',
    ticket_id: 't-1',
    metadata: { ticket_number: '15257' },
    created_at: '2026-11-30T01:20:00Z',
    ticket: { id: 't-1', number: '15257', draw_name: 'Lotería de Navidad' },
    actor: { display_name: 'Sistema', email: null },
  },
]

describe('auditHelper', () => {
  it('resolveAuditEventMeta formats TICKET_CREATED, TICKET_DELETED, SHARE_RENOUNCED and legal events', () => {
    const created = resolveAuditEventMeta('TICKET_CREATED')
    assert.equal(created.title, 'Décimo registrado')
    assert.equal(created.category, 'ticket')

    const deleted = resolveAuditEventMeta('TICKET_DELETED')
    assert.equal(deleted.title, 'Décimo eliminado')
    assert.equal(deleted.category, 'ticket')
    assert.equal(deleted.iconName, 'trash')

    const renounced = resolveAuditEventMeta('SHARE_RENOUNCED')
    assert.equal(renounced.title, 'Renuncia a participación')
    assert.equal(renounced.category, 'share')

    const certified = resolveAuditEventMeta('CUSTODY_CERTIFIED')
    assert.equal(certified.category, 'legal')
  })

  it('resolveAuditEventMeta provides a safe fallback for unknown future actions', () => {
    const unknown = resolveAuditEventMeta('FUTURE_CUSTOM_ACTION')
    assert.equal(unknown.title, 'FUTURE CUSTOM ACTION')
    assert.equal(unknown.category, 'ticket')
    assert.equal(unknown.iconName, 'clock')
  })

  it('resolveAuditTicketInfo falls back to metadata.ticket_number and marks deleted tickets', () => {
    const activeInfo = resolveAuditTicketInfo(SAMPLE_EVENTS[0])
    assert.equal(activeInfo.ticketId, 't-1')
    assert.equal(activeInfo.ticketNumber, '15257')
    assert.equal(activeInfo.isDeleted, false)

    const deletedInfo = resolveAuditTicketInfo(SAMPLE_EVENTS[1])
    assert.equal(deletedInfo.ticketId, null)
    assert.equal(deletedInfo.ticketNumber, '99881')
    assert.equal(deletedInfo.drawName, 'El Niño')
    assert.equal(deletedInfo.isDeleted, true)
  })

  it('filterAuditEvents filters by category (Todos, Décimos, Participaciones, Firmas y Legal) and query', () => {
    const all = filterAuditEvents(SAMPLE_EVENTS, { category: 'all', query: '' })
    assert.equal(all.length, 5)

    const ticketsOnly = filterAuditEvents(SAMPLE_EVENTS, { category: 'ticket', query: '' })
    assert.deepEqual(
      ticketsOnly.map((e) => e.id),
      ['evt-1', 'evt-2', 'evt-5']
    )

    const sharesOnly = filterAuditEvents(SAMPLE_EVENTS, { category: 'share', query: '' })
    assert.deepEqual(
      sharesOnly.map((e) => e.id),
      ['evt-3']
    )

    const legalOnly = filterAuditEvents(SAMPLE_EVENTS, { category: 'legal', query: '' })
    assert.deepEqual(
      legalOnly.map((e) => e.id),
      ['evt-4']
    )

    const searchDeleted = filterAuditEvents(SAMPLE_EVENTS, { category: 'all', query: '99881' })
    assert.deepEqual(
      searchDeleted.map((e) => e.id),
      ['evt-2']
    )
  })
})
