import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildTicketCreatedToast, TICKET_CREATED_TOAST_MS } from '../ticketCreatedToast.ts'

test('buildTicketCreatedToast muestra el número del décimo añadido', () => {
  assert.equal(buildTicketCreatedToast('28939'), 'Décimo 28939 añadido')
  assert.equal(buildTicketCreatedToast(' 00123 '), 'Décimo 00123 añadido')
  assert.equal(buildTicketCreatedToast(''), 'Décimo añadido')
  assert.equal(buildTicketCreatedToast(null), 'Décimo añadido')
})

test('El aviso de décimo añadido es breve (2–3 s)', () => {
  assert.ok(TICKET_CREATED_TOAST_MS >= 2000 && TICKET_CREATED_TOAST_MS <= 3000)
})

test('TicketsPage ya no muestra el diálogo intermedio «Décimo añadido»', () => {
  const page = readFileSync(resolve(process.cwd(), 'src/pages/TicketsPage.tsx'), 'utf8')
  assert.ok(!page.includes('createdTicketModal'))
  assert.ok(!page.includes('Añadir otro décimo'))
  assert.ok(page.includes('buildTicketCreatedToast(createdNumber)'))
})
