import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computeEqualSplitPreview } from '../equalSplitPreview.ts'

test('Partes iguales incluyéndote: tú absorbes el redondeo y se crean N-1 participaciones', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 3, ownerIncluded: true })
  assert.equal(p.basePart, 33.33)
  assert.equal(p.ownerPart, 33.34)
  assert.equal(p.participationCount, 2)
  assert.equal(p.ownerLine, 'Tú: 33.34%')
  assert.equal(p.participationsLine, '2 Participaciones de: 33.33% cada una')
  assert.equal(p.excludedNotice, null)
})

test('Partes iguales con 2 partes incluyéndote usa el singular «Participación»', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 2, ownerIncluded: true })
  assert.equal(p.participationsLine, '1 Participación de: 50% cada una')
  assert.equal(p.ownerLine, 'Tú: 50%')
})

test('Partes iguales sin incluirte: Tú 0% y aviso explicativo', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 4, ownerIncluded: false })
  assert.equal(p.ownerPart, 0)
  assert.equal(p.ownerLine, 'Tú: 0%')
  assert.equal(p.participationsLine, '4 Participaciones de: 25% cada una')
  assert.equal(
    p.excludedNotice,
    'Se crearán 4 participaciones para otras personas y tú no recibirás parte del premio.'
  )
})

test('CreateParticipationSheet usa «¿Te incluye?», textos nuevos y sin colores fijos claros', () => {
  const src = readFileSync(
    resolve(process.cwd(), 'src/components/tickets/CreateParticipationSheet.tsx'),
    'utf8'
  )
  const equalBlock = src.slice(src.indexOf('MODO A: Partes Iguales'), src.indexOf('MODO B: Porcentaje Manual'))
  assert.ok(equalBlock.includes('¿Te incluye?'))
  assert.ok(!src.includes('El propietario no recibe parte del premio'))
  assert.ok(!src.includes('absorbe redondeo'))
  assert.ok(!src.includes('para consolidar el reparto'))
  assert.ok(src.includes('Las invitaciones pendientes previas se cancelarán.'))
  assert.ok(src.includes('<span>Crear participaciones</span>'))
  assert.ok(!src.includes('Crear participaciones a partes iguales'))
  assert.ok(!equalBlock.includes('font-mono'))
  assert.ok(!equalBlock.includes('bg-white '))
  assert.ok(!equalBlock.includes('text-gray-'))
  assert.ok(equalBlock.includes('aria-checked={ownerParticipates}'))
})
