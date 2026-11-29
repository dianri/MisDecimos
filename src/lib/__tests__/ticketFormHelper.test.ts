import test from 'node:test'
import assert from 'node:assert/strict'
import {
  FIXED_TICKET_PRICE_EUROS,
  FIXED_TICKET_PRICE_LABEL,
  normalizeTicketField,
  normalizeTicketNumbers,
} from '../ticketFormHelper.ts'

test('normalizeTicketNumbers - rellena con ceros a la izquierda numero (5), serie (3) y fraccion (2)', () => {
  const normalized = normalizeTicketNumbers({
    number: '5234',
    serie: '65',
    fraccion: '7',
  })

  assert.equal(normalized.number, '05234')
  assert.equal(normalized.serie, '065')
  assert.equal(normalized.fraccion, '07')
})

test('normalizeTicketNumbers - mantiene vacios los campos sin digitos sin rellenar', () => {
  const normalized = normalizeTicketNumbers({
    number: '',
    serie: '',
    fraccion: '',
  })

  assert.equal(normalized.number, '')
  assert.equal(normalized.serie, '')
  assert.equal(normalized.fraccion, '')
  assert.equal(normalizeTicketField('abc', 5), '')
})

test('ticketFormHelper - precio oficial fijo bloqueado en 20 EUR', () => {
  assert.equal(FIXED_TICKET_PRICE_EUROS, 20)
  assert.equal(FIXED_TICKET_PRICE_LABEL, '20,00 €')
})
