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
  // v1.38.0: el propietario ve el mismo porcentaje que los demás; el resto queda oculto
  assert.equal(p.ownerLine, 'Tú: 33.33%')
  assert.deepEqual(p.participationLines, ['Participación 1: 33.33%', 'Participación 2: 33.33%'])
  assert.equal(p.excludedNotice, null)
})

test('Partes iguales con 2 partes incluyéndote: una sola línea «Participación» sin numerar', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 2, ownerIncluded: true })
  assert.deepEqual(p.participationLines, ['Participación: 50%'])
  assert.equal(p.ownerLine, 'Tú: 50%')
})

test('Partes iguales sin incluirte: Tú 0% y aviso explicativo', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 4, ownerIncluded: false })
  assert.equal(p.ownerPart, 0)
  assert.equal(p.ownerLine, 'Tú: 0%')
  assert.equal(p.participationLines.length, 4)
  assert.equal(p.participationLines[3], 'Participación 4: 25%')
  assert.ok(p.participationLines.every((l) => !l.includes('cada una')))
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
  const equalBlock = src.slice(src.indexOf('Reparto a partes iguales (único modo'), src.indexOf('Pie fijo'))
  // v1.35.0: solo partes iguales
  assert.ok(!src.includes('Porcentaje manual'))
  assert.ok(!src.includes('create_manual_participation'))
  assert.ok(equalBlock.includes('¿Te incluye?'))
  assert.ok(!src.includes('El propietario no recibe parte del premio'))
  assert.ok(!src.includes('absorbe redondeo'))
  assert.ok(!src.includes('para consolidar el reparto'))
  assert.ok(src.includes('El décimo se reparte una sola vez'))
  assert.ok(src.includes('<span>Crear participaciones</span>'))
  assert.ok(!src.includes('Crear participaciones a partes iguales'))
  assert.ok(!equalBlock.includes('font-mono'))
  assert.ok(!equalBlock.includes('bg-white '))
  assert.ok(!equalBlock.includes('text-gray-'))
  assert.ok(equalBlock.includes('aria-checked={ownerParticipates}'))
})

test('v1.38.0: sin incluirte, las partes se truncan y el resto (0,01) queda oculto para el propietario', () => {
  const p = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 3, ownerIncluded: false })
  assert.equal(p.basePart, 33.33)
  assert.equal(p.ownerPart, 0.01)
  assert.equal(p.ownerLine, 'Tú: 0%')
  const six = computeEqualSplitPreview({ availablePercentage: 100, partsCount: 6, ownerIncluded: true })
  assert.equal(six.basePart, 16.66)
  assert.equal(six.ownerPart, 16.7)
  assert.equal(six.ownerLine, 'Tú: 16.66%')
})
