import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolveCardNotePreview } from '../ticketCardHelper.ts'
import { PRIVACY_POLICY_VERSION, PRIVACY_POLICY_SECTIONS } from '../legalPages.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('resolveCardNotePreview (v1.41.0) - una línea, sin notas vacías', () => {
  assert.equal(resolveCardNotePreview(null), null)
  assert.equal(resolveCardNotePreview(undefined), null)
  assert.equal(resolveCardNotePreview('   \n\t '), null)
  assert.equal(resolveCardNotePreview('  Comprado en\nla administración 5  '), 'Comprado en la administración 5')
})

test('Tarjeta de la lista (v1.41.0) - muestra la línea de notas truncada con «…» solo si hay notas', () => {
  const card = read('../../components/tickets/TicketListItemCard.tsx')
  assert.match(card, /notePreview\?: string \| null/)
  assert.match(card, /\{notePreview && \(/)
  assert.match(card, /StickyNote/)
  assert.match(card, /className="truncate italic"/)

  const page = read('../../pages/TicketsPage.tsx')
  // Una sola consulta de las notas propias para toda la lista
  assert.match(page, /from\('ticket_user_notes'\)\.select\('ticket_id, notes'\)\.eq\('user_id', user\.id\)/)
  assert.match(page, /notePreview=\{noteByTicketId\[item\.ticket\.id\]\}/)
})

test('TermsReacceptanceGate (v1.41.0) - modal sin cierre que guarda la nueva versión o cierra sesión', () => {
  const gate = read('../../components/common/TermsReacceptanceGate.tsx')
  assert.match(gate, /needsTermsReacceptance\(/)
  assert.match(gate, /terms_version: CURRENT_TERMS_VERSION \}/)
  assert.match(gate, /Acepto los Términos y Condiciones/)
  assert.match(gate, /No acepto, cerrar sesión/)
  // Debajo de la pantalla de bloqueo biométrico (z-50)
  assert.match(gate, /fixed inset-0 z-\[45\]/)

  const app = read('../../App.tsx')
  assert.match(app, /<TermsReacceptanceGate \/>/)
})

test('Política de privacidad v3 (v1.41.0) - 9 secciones del texto del propietario', () => {
  assert.equal(PRIVACY_POLICY_VERSION, '2026-12-v3')
  assert.equal(PRIVACY_POLICY_SECTIONS.length, 9)
  for (const s of PRIVACY_POLICY_SECTIONS) assert.ok(s.body.trim().length > 30)
})
