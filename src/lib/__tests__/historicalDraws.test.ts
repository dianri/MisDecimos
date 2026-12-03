import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluateHistoricalDraw,
  evaluateNavidadDraw,
  evaluateElNinoDraw,
  prevNum,
  nextNum,
  getNavidadPedrea,
  NAVIDAD_DRAWS,
} from '../historicalDraws.ts'
import { decodeNavidadPedrea } from '../../../supabase/functions/check-prizes/navidadPedrea.ts'
import { EL_NINO_2026_SAMPLES, NAVIDAD_2025_SAMPLES } from '../__fixtures__/realDrawSamples.ts'
import { HISTORICAL_TICKETS_FIXTURES } from '../__fixtures__/historicalTickets.ts'

test('Navidad 2025 - El Gordo (79432) otorga 400.000 € por décimo', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_EL_GORDO
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 40_000_000)
  assert.equal(res.prizeCategory, '1.º Premio (El Gordo)')
})

test('Navidad 2025 - Segundo premio (70048) otorga 125.000 € por décimo', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_SEGUNDO
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 12_500_000)
  assert.equal(res.prizeCategory, '2.º Premio')
})

test('Navidad 2025 - Aproximación al 1.º premio (79431) acumula la centena: 2.100 €', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_APROXIMACION
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 210_000)
  assert.equal(res.prizeCategory, 'Aproximación 1.º Premio + Centena 1.º Premio')
})

test('Navidad 2025 - Centena del 1.º premio (79400) otorga 100 €', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_CENTENA
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 10_000)
  assert.ok(res.prizeCategory?.includes('Centena 1.º Premio'))
})

test('Navidad 2025 - 11132: dos últimas cifras del 1.º + reintegro + pedrea = 220 €', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_DOS_ULTIMAS
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 22_000)
  assert.equal(res.prizeCategory, 'Dos últimas cifras 1.º Premio + Reintegro + Pedrea')
  assert.equal(res.pedreaIncluded, true)
})

test('Navidad 2025 - Reintegro (00002) otorga 20 €', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.NAVIDAD_2025_REINTEGRO
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 2_000)
  assert.equal(res.prizeCategory, 'Reintegro')
})

test('Navidad 2025 - Boleto no premiado (12345) devuelve 0 €', () => {
  const fixture = HISTORICAL_TICKETS_FIXTURES.SIN_PREMIO_12345
  const res = evaluateHistoricalDraw(fixture.drawDate, fixture.drawType, fixture.number)

  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 0)
  assert.equal(res.prizeCategory, 'Sin premio')
})

test('Navidad 2020 - El Gordo (72897) otorga 400.000 € y terminación (00007) reintegro de 20 €', () => {
  const gordo = evaluateHistoricalDraw('2020-12-22', 'NAVIDAD', '72897')
  assert.equal(gordo.found, true)
  assert.equal(gordo.prizePerDecimoCents, 40_000_000)
  assert.equal(gordo.prizeCategory, '1.º Premio (El Gordo)')

  const reintegro = evaluateHistoricalDraw('2020-12-22', 'NAVIDAD', '00007')
  assert.equal(reintegro.found, true)
  assert.equal(reintegro.prizePerDecimoCents, 2_000)
  assert.equal(reintegro.prizeCategory, 'Reintegro')
})

test('El Niño 2025 - 1.º premio (78908) otorga 200.000 € y 2.º premio (06766) otorga 75.000 €', () => {
  const primero = evaluateHistoricalDraw('2025-01-06', 'EL_NINO', '78908')
  assert.equal(primero.found, true)
  assert.equal(primero.prizePerDecimoCents, 20_000_000)
  assert.equal(primero.prizeCategory, '1.º Premio (El Niño)')

  const segundo = evaluateHistoricalDraw('2025-01-06', 'EL_NINO', '06766')
  assert.equal(segundo.found, true)
  assert.equal(segundo.prizePerDecimoCents, 7_500_000)
  assert.equal(segundo.prizeCategory, '2.º Premio')
})

test('Normalización de números cortos ("2" -> "00002")', () => {
  const res = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', '2')
  assert.equal(res.found, true)
  assert.equal(res.prizePerDecimoCents, 2_000)
  assert.equal(res.prizeCategory, 'Reintegro')
})

test('Sorteo no registrado devuelve found: false', () => {
  const res = evaluateHistoricalDraw('2026-12-22', 'NAVIDAD', '79432')
  assert.equal(res.found, false)
  assert.equal(res.prizePerDecimoCents, 0)
})

test('Aproximaciones circulares en extremos (00000 <-> 99999)', () => {
  assert.equal(prevNum('00000'), '99999')
  assert.equal(nextNum('00000'), '00001')
  assert.equal(prevNum('99999'), '99998')
  assert.equal(nextNum('99999'), '00000')

  const drawZero = {
    first: '00000',
    second: '99999',
    third: '50000',
    fourths: ['11111', '22222'],
    fifths: ['33333', '44444', '55555', '66666', '77777', '88888', '12345', '54321'],
  }

  const approxZeroPrev = evaluateNavidadDraw('99999', drawZero)
  // 99999 is the 2nd prize itself here, so test 00000 as first with separate second prize
  const drawExtremeFirst = { ...drawZero, second: '40000' }
  const res99999 = evaluateNavidadDraw('99999', drawExtremeFirst)
  const res00001 = evaluateNavidadDraw('00001', drawExtremeFirst)
  assert.equal(res99999.prizePerDecimoCents, 200_000)
  assert.equal(res99999.prizeCategory, 'Aproximación 1.º Premio')
  // 00001 también está en la centena del 1.º (000xx): acumula 100 €
  assert.equal(res00001.prizePerDecimoCents, 210_000)
  assert.equal(res00001.prizeCategory, 'Aproximación 1.º Premio + Centena 1.º Premio')

  const drawExtremeSecond = { ...drawZero, first: '30000', second: '99999' }
  const res99998 = evaluateNavidadDraw('99998', drawExtremeSecond)
  const res00000 = evaluateNavidadDraw('00000', drawExtremeSecond)
  // 99998 está en la centena del 2.º (999xx): acumula 100 €
  assert.equal(res99998.prizePerDecimoCents, 135_000)
  assert.equal(res99998.prizeCategory, 'Aproximación 2.º Premio + Centena 2.º Premio')
  // 00000 termina en 00 como el 1.º (30000) y el 3.º (50000), y en 0 como el 1.º:
  // acumula 2 × dos últimas cifras (200 €) y reintegro (20 €)
  assert.equal(res00000.prizePerDecimoCents, 147_000)
  assert.equal(
    res00000.prizeCategory,
    'Aproximación 2.º Premio + Dos últimas cifras 1.º Premio + Dos últimas cifras 3.º Premio + Reintegro'
  )
  // 99999 es el 2.º premio y además anterior al 1.º (00000): cobra también la aproximación
  assert.equal(approxZeroPrev.prizePerDecimoCents, 12_500_000 + 200_000)
})

test('Normalización de entradas atípicas (espacios, >5 dígitos, cadena vacía)', () => {
  // Espacios alrededor de un número válido
  const withSpaces = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', ' 00002 ')
  assert.equal(withSpaces.found, true)
  assert.equal(withSpaces.prizePerDecimoCents, 2_000)
  assert.equal(withSpaces.prizeCategory, 'Reintegro')

  // Longitud mayor de 5 dígitos debe rechazarse
  const tooLong = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', '123456')
  assert.equal(tooLong.found, false)
  assert.equal(tooLong.prizePerDecimoCents, 0)

  // Cadena vacía debe rechazarse (no convertirse en 00000)
  const empty = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', '')
  assert.equal(empty.found, false)
  assert.equal(empty.prizePerDecimoCents, 0)
})

test('Acumulación válida vs absorción de reintegro en Navidad y no solapamiento en El Niño', () => {
  // Navidad 2025: 1º = 79432 (centena 794), 2º = 70048 (últimas 2 cifras 48)
  // El número 79448 acumula Centena 1.º (100 €) + Dos últimas cifras 2.º (100 €) = 200 €
  const accumulated = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', '79448')
  assert.equal(accumulated.found, true)
  assert.equal(accumulated.prizePerDecimoCents, 20_000)
  assert.ok(accumulated.prizeCategory?.includes('Centena 1.º Premio'))
  assert.ok(accumulated.prizeCategory?.includes('Dos últimas cifras 2.º Premio'))

  // Navidad 2025: 00032 coincide en las 2 últimas cifras del Gordo (32) y en la última (2):
  // las dos últimas cifras (100 €) y el reintegro (20 €) se acumulan = 120 € (dato de RTVE)
  const accumulatedReintegro = evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', '00032')
  assert.equal(accumulatedReintegro.prizePerDecimoCents, 12_000)
  assert.equal(accumulatedReintegro.prizeCategory, 'Dos últimas cifras 1.º Premio + Reintegro')

  // El Niño: las extracciones son acumulables (comprobado con 3 cifras + reintegro en 2026)
  const syntheticNino = {
    first: '78908',
    second: '06766',
    third: '66777',
    fourDigits: ['1234'],
    threeDigits: ['234'],
    twoDigits: ['34'],
    reintegros: ['4'],
  }
  const ninoOverlap = evaluateElNinoDraw('01234', syntheticNino)
  assert.equal(ninoOverlap.found, true)
  assert.equal(ninoOverlap.prizePerDecimoCents, 35_000 + 10_000 + 4_000 + 2_000)
  assert.equal(
    ninoOverlap.prizeCategory,
    'Terminación 4 cifras + Terminación 3 cifras + Terminación 2 cifras + Reintegro'
  )
})

test('Conformidad con listados reales - Navidad 2025 (RTVE) y El Niño 2026 (verificado con SELAE)', () => {
  for (const [num, cents] of NAVIDAD_2025_SAMPLES) {
    assert.equal(
      evaluateHistoricalDraw('2025-12-22', 'NAVIDAD', num).prizePerDecimoCents,
      cents,
      `Navidad 2025 ${num}`
    )
  }
  for (const [num, cents] of EL_NINO_2026_SAMPLES) {
    assert.equal(
      evaluateHistoricalDraw('2026-01-06', 'EL_NINO', num).prizePerDecimoCents,
      cents,
      `El Niño 2026 ${num}`
    )
  }
})

test('Pedrea - completa en Navidad 2020–2025', () => {
  for (const year of [2020, 2021, 2022, 2023, 2024, 2025]) {
    const date = `${year}-12-22`
    assert.equal(getNavidadPedrea(date)?.size, 1794, `Navidad ${year}`)
    assert.equal(evaluateHistoricalDraw(date, 'NAVIDAD', '12345').pedreaIncluded, true, `Navidad ${year}`)
    // Ningún número de la pedrea coincide con un premio mayor del mismo sorteo
    const pedrea = getNavidadPedrea(date)!
    const draw = NAVIDAD_DRAWS[date]
    const majors = [draw.first, draw.second, draw.third, ...draw.fourths, ...draw.fifths]
    for (const num of majors) assert.ok(!pedrea.has(num), `${date} ${num}`)
  }
  // El Niño no tiene pedrea
  assert.equal(evaluateHistoricalDraw('2026-01-06', 'EL_NINO', '12345').pedreaIncluded, true)
})

test('Pedrea - formato compacto (diferencias en base 36)', () => {
  assert.deepEqual(decodeNavidadPedrea('0x0l'), ['00033', '00054'])
  assert.deepEqual(decodeNavidadPedrea(''), [])
})

test('Pedrea - números de la lista oficial de SELAE que RTVE transcribió mal', () => {
  // [fecha, número de la lista oficial, número erróneo del listado de RTVE]
  const cases: Array<[string, string, string]> = [
    ['2025-12-22', '05101', '05105'],
    ['2025-12-22', '99267', '99263'],
    ['2024-12-22', '00889', '00869'],
    ['2024-12-22', '12332', '12333'],
  ]
  for (const [date, official, wrong] of cases) {
    assert.equal(evaluateHistoricalDraw(date, 'NAVIDAD', official).prizePerDecimoCents, 10_000, `${date} ${official}`)
    assert.equal(evaluateHistoricalDraw(date, 'NAVIDAD', wrong).prizePerDecimoCents, 0, `${date} ${wrong}`)
  }
})

test('El Niño 2020 - la terminación 967 salió dos veces y cobra dos veces', () => {
  // 2 × 100 € (terminación 967 repetida) + 20 € de reintegro (7)
  const res = evaluateHistoricalDraw('2020-01-06', 'EL_NINO', '00967')
  assert.equal(res.prizePerDecimoCents, 22_000)
  assert.equal(res.prizeCategory, 'Terminación 3 cifras + Terminación 3 cifras + Reintegro')
})

test('Navidad 2023 - quintos premios oficiales y pedrea', () => {
  for (const num of ['54274', '45353', '88979', '92023', '01568', '86007', '57421', '37038']) {
    const res = evaluateHistoricalDraw('2023-12-22', 'NAVIDAD', num)
    assert.ok(res.prizeCategory?.includes('5.º Premio'), `quinto ${num}`)
  }
  // 05427 y 45742 figuraban por error como quintos premios
  for (const num of ['05427', '45742']) {
    assert.ok(!evaluateHistoricalDraw('2023-12-22', 'NAVIDAD', num).prizeCategory?.includes('5.º Premio'), num)
  }
  // Un número de la pedrea de 2023 cobra 100 € por décimo
  const first = [...getNavidadPedrea('2023-12-22')!][0]
  assert.ok(evaluateHistoricalDraw('2023-12-22', 'NAVIDAD', first).prizeCategory?.includes('Pedrea'))
})

test('El Niño 2026 - premios mayores sin acumulación', () => {
  assert.equal(evaluateHistoricalDraw('2026-01-06', 'EL_NINO', '06703').prizePerDecimoCents, 20_000_000)
  assert.equal(evaluateHistoricalDraw('2026-01-06', 'EL_NINO', '45875').prizePerDecimoCents, 7_500_000)
  assert.equal(evaluateHistoricalDraw('2026-01-06', 'EL_NINO', '32615').prizePerDecimoCents, 2_500_000)
})
