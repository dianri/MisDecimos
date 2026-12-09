import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computeDisplayShares, formatRemainderNote } from '../shareAmountAllocation.ts'
import { computeEqualSplitPreview } from '../equalSplitPreview.ts'
import { floorEuros } from '../legalPdfGenerator.ts'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

test('importes iguales: 3 partes de 20 € → 33,33 % y 6,66 € para todos', () => {
  const d = computeDisplayShares(2000, [
    { id: 'o', percentage: 33.34, isOwner: true },
    { id: 'a', percentage: 33.33, isOwner: false },
    { id: 'b', percentage: 33.33, isOwner: false },
  ])
  for (const id of ['o', 'a', 'b']) assert.deepEqual(d.byId.get(id), { percentage: 33.33, cents: 666 })
  assert.equal(d.remainderCents, 2)
  assert.equal(d.remainderPercent, 0.01)
  assert.match(formatRemainderNote(d) ?? '', /0,01 % · 0,02 €\) a cargo del propietario/)
})

test('importes iguales: sin resto no hay nota; reparto desigual mantiene el % real', () => {
  const half = computeDisplayShares(2000, [
    { id: 'o', percentage: 50, isOwner: true },
    { id: 'a', percentage: 50, isOwner: false },
  ])
  assert.equal(half.byId.get('o')?.cents, 1000)
  assert.equal(formatRemainderNote(half), null)
  const uneven = computeDisplayShares(2000, [
    { id: 'o', percentage: 50, isOwner: true },
    { id: 'a', percentage: 25, isOwner: false },
    { id: 'b', percentage: 25, isOwner: false },
  ])
  assert.equal(uneven.byId.get('o')?.percentage, 50)
  assert.equal(uneven.byId.get('o')?.cents, 1000)
})

test('Nueva participación: el propietario ve 33,33 % y cada parte 6,66 €', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 3, ownerIncluded: true, totalCents: 2000 })
  assert.equal(p.visibleOwnerPart, 33.33)
  assert.equal(p.partCents, 666)
  const sheet = read('src/components/tickets/CreateParticipationSheet.tsx')
  assert.match(sheet, /splitPreview\.visibleOwnerPart/)
  assert.doesNotMatch(sheet, /\{splitPreview\.ownerPart\}%/)
})

test('PDF: importes a la baja y nota del resto', () => {
  assert.equal(floorEuros(6.6666), 6.66)
  assert.equal(floorEuros(5), 5)
  const tab = read('src/components/tickets/LegalCertificationTab.tsx')
  assert.match(tab, /amountsNote: formatRemainderNote\(pdfDisplay\)/)
  assert.doesNotMatch(tab, /amountEuros: \(Number\(ticket\.ticket_price/)
})

test('Archivados: borrado verificado en servidor con mensaje de compartidos', () => {
  const sql = read('supabase/migrations/20261209090000_delete_own_ticket.sql')
  assert.match(sql, /Los décimos compartidos no se pueden eliminar de archivados\./)
  assert.match(sql, /status = 'PENDIENTE'/)
  assert.match(sql, /get diagnostics v_deleted = row_count/)
  assert.match(sql, /revoke execute on function public\.delete_own_ticket\(uuid, boolean\) from public, anon/)
  assert.match(sql, /-- ROLLBACK:/)
  const profile = read('src/pages/ProfilePage.tsx')
  assert.match(profile, /rpc\('delete_own_ticket', \{\s*p_ticket_id: ticketId,\s*p_from_archive: true,/)
  assert.doesNotMatch(profile, /from\('tickets'\)\.delete\(\)/)
  assert.doesNotMatch(read('src/pages/TicketsPage.tsx'), /from\('tickets'\)\.delete\(\)/)
})
