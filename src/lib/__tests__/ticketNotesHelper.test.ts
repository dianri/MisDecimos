import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  canViewTicketNotes,
  MAX_TICKET_NOTES_LENGTH,
  normalizeTicketNotes,
} from '../ticketNotesHelper.ts'

describe('ticketNotesHelper', () => {
  it('normalizeTicketNotes preserves newlines, trims ends and strips dangerous control chars', () => {
    const raw = '  Guardado en caja fuerte\r\nEntregar a Marta\u0000\u0007  '
    assert.equal(normalizeTicketNotes(raw), 'Guardado en caja fuerte\nEntregar a Marta')
  })

  it('normalizeTicketNotes converts whitespace-only input to null', () => {
    assert.equal(normalizeTicketNotes(''), null)
    assert.equal(normalizeTicketNotes('   \n\t  '), null)
  })

  it('normalizeTicketNotes truncates to MAX_TICKET_NOTES_LENGTH (2000 chars)', () => {
    const longText = 'a'.repeat(2500)
    const normalized = normalizeTicketNotes(longText)
    assert.ok(normalized !== null)
    assert.equal(normalized.length, MAX_TICKET_NOTES_LENGTH)
  })

  it('canViewTicketNotes is always true for owner and only when non-empty for participants', () => {
    assert.equal(canViewTicketNotes(true, null), true)
    assert.equal(canViewTicketNotes(true, '   '), true)
    assert.equal(canViewTicketNotes(true, 'Nota del dueño'), true)

    assert.equal(canViewTicketNotes(false, null), false)
    assert.equal(canViewTicketNotes(false, undefined), false)
    assert.equal(canViewTicketNotes(false, '   \n '), false)
    assert.equal(canViewTicketNotes(false, 'Nota visible para partícipe'), true)
  })
})
