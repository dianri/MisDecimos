import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  buildDecimoPresets,
  describePercentInDecimos,
  formatDecimoCount,
  normalizeDecimoCount,
  percentForDecimos,
  perDecimoPrice,
} from '../decimoCount.ts'
import {
  normalizeDecimoCount as serverNormalize,
  totalPrizeCents,
} from '../../../supabase/functions/check-prizes/decimoCount.ts'

test('La cantidad de décimos va de 1 a 10', () => {
  assert.equal(normalizeDecimoCount(undefined), 1)
  assert.equal(normalizeDecimoCount(0), 1)
  assert.equal(normalizeDecimoCount(3), 3)
  assert.equal(normalizeDecimoCount(25), 10)
  assert.equal(serverNormalize(null), 1)
  assert.equal(serverNormalize(11), 10)
})

test('El premio registrado es el premio por décimo por la cantidad', () => {
  assert.equal(totalPrizeCents(40000000, 3), 120000000)
  assert.equal(totalPrizeCents(2000, undefined), 2000)
  assert.equal(totalPrizeCents(0, 5), 0)
})

test('Textos y precio por décimo', () => {
  assert.equal(formatDecimoCount(1), '1 décimo')
  assert.equal(formatDecimoCount(3), '3 décimos')
  assert.equal(perDecimoPrice(60, 3), 20)
  assert.equal(perDecimoPrice(20, 1), 20)
})

test('Botones por décimos: porcentaje de cada uno y límite del disponible', () => {
  assert.equal(percentForDecimos(1, 3), 33.33)
  assert.equal(percentForDecimos(2, 3), 66.67)
  assert.deepEqual(
    buildDecimoPresets(3, 100).map((p) => [p.label, p.percentage]),
    [['1 décimo', 33.33], ['2 décimos', 66.67]]
  )
  assert.deepEqual(buildDecimoPresets(4, 50).map((p) => p.decimos), [1, 2])
  assert.deepEqual(buildDecimoPresets(1, 100), [])
})

test('Equivalencia de un porcentaje en décimos', () => {
  assert.equal(describePercentInDecimos(33.33, 3, 60), 'equivale a 1 décimo (20,00 €)')
  assert.equal(describePercentInDecimos(50, 3, 60), 'equivale a 1,5 décimos (30,00 €)')
  assert.equal(describePercentInDecimos(50, 1, 20), '')
})

test('check-prizes registra el total según la cantidad de décimos', () => {
  const src = readFileSync(
    resolve(process.cwd(), 'supabase/functions/check-prizes/index.ts'),
    'utf8'
  )
  assert.ok(src.includes("owner_id, decimo_count')"))
  assert.equal((src.match(/totalPrizeCents\(/g) || []).length, 3)
  assert.ok(src.includes('prizeAmountCents: prizePerDecimoCents,'))
})

test('Migración de décimos agrupados: límite 1-10, plural en avisos y ROLLBACK', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261203230000_ticket_decimo_count.sql'),
    'utf8'
  )
  assert.ok(sql.includes('check (decimo_count between 1 and 10)'))
  assert.ok(sql.includes('round(p_ticket_price * v_count, 2)'))
  assert.ok(sql.includes("'¡Décimos premiados!'"))
  assert.ok(sql.includes('-- ROLLBACK:'))
})

test('Alta de décimo: sin subtítulo, botón «Guardar» y selector de 1 a 10', () => {
  const form = readFileSync(resolve(process.cwd(), 'src/components/tickets/TicketFormModal.tsx'), 'utf8')
  assert.ok(!form.includes('Añade tu décimo para compartir cuotas'))
  assert.ok(!form.includes('Guardar y Custodiar Décimo'))
  assert.ok(form.includes("isEditMode ? 'Guardar cambios' : 'Guardar'"))
  assert.ok(form.includes('Décimos de este número'))
  assert.ok(form.includes('p_decimo_count: normalizeDecimoCount(decimoCount)'))
})
