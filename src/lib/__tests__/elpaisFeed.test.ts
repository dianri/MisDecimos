import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildElPaisUrl, parseElPaisFeed } from '../../../supabase/functions/check-prizes/elpaisFeed.ts'

test('parseElPaisFeed - antes del sorteo la API devuelve error 1 (respuesta real del 02-12-2026)', () => {
  assert.deepEqual(parseElPaisFeed('busqueda={"error":1}\n', '12345'), { kind: 'no_results' })
  assert.deepEqual(parseElPaisFeed('busqueda={"numero":12345,"premio":0,"status":0,"error":0}'), { kind: 'no_results' })
})

test('parseElPaisFeed - durante el sorteo (status 1) no registra resultado', () => {
  assert.deepEqual(parseElPaisFeed('busqueda={"numero":12345,"premio":0,"status":1,"error":0};', '12345'), {
    kind: 'in_progress',
    partialPrizeCents: 0,
  })
  assert.deepEqual(parseElPaisFeed('busqueda={"numero":5,"premio":1000,"status":1,"error":0}', '00005'), {
    kind: 'in_progress',
    partialPrizeCents: 100_000,
  })
})

test('parseElPaisFeed - listas provisional (2, 3) y oficial (4), premio en euros por décimo', () => {
  assert.deepEqual(parseElPaisFeed('busqueda={"numero":12345,"premio":100,"timestamp":1,"status":2,"error":0}', '12345'), {
    kind: 'result',
    prizeAmountCents: 10_000,
    listStatus: 'provisional',
    status: 2,
  })
  const semi = parseElPaisFeed('busqueda={"numero":12345,"premio":20,"status":3,"error":0}', '12345')
  assert.equal(semi.kind === 'result' && semi.listStatus, 'provisional')
  assert.deepEqual(parseElPaisFeed('busqueda={"numero":72480,"premio":400000,"status":4,"error":0}', '72480'), {
    kind: 'result',
    prizeAmountCents: 40_000_000,
    listStatus: 'final',
    status: 4,
  })
  const none = parseElPaisFeed('busqueda={"numero":11111,"premio":0,"status":4,"error":0}', '11111')
  assert.equal(none.kind === 'result' && none.prizeAmountCents, 0)
  // Céntimos sin errores de coma flotante
  const decimals = parseElPaisFeed('busqueda={"numero":1,"premio":"19.99","status":4,"error":0}', '00001')
  assert.equal(decimals.kind === 'result' && decimals.prizeAmountCents, 1999)
})

test('parseElPaisFeed - respuestas no válidas no se registran', () => {
  assert.equal(parseElPaisFeed('<html>502 Bad Gateway</html>').kind, 'invalid')
  assert.equal(parseElPaisFeed('').kind, 'invalid')
  assert.equal(parseElPaisFeed('busqueda=null').kind, 'invalid')
  assert.equal(parseElPaisFeed('busqueda={"numero":12345,"premio":-5,"status":4,"error":0}', '12345').kind, 'invalid')
  assert.equal(parseElPaisFeed('busqueda={"numero":12345,"premio":"x","status":4,"error":0}', '12345').kind, 'invalid')
  assert.equal(parseElPaisFeed('busqueda={"numero":54321,"premio":100,"status":4,"error":0}', '12345').kind, 'invalid')
})

test('buildElPaisUrl - Navidad y El Niño, número sin ceros a la izquierda', () => {
  assert.equal(buildElPaisUrl('01234', 'NAVIDAD', '2026-12-22'), 'https://api.elpais.com/ws/LoteriaNavidadPremiados?n=1234')
  assert.equal(buildElPaisUrl('00005', 'EL_NINO', '2027-01-06'), 'https://api.elpais.com/ws/LoteriaNinoPremiados?n=5')
  assert.equal(buildElPaisUrl('12345', 'OTRO', '2027-01-06'), 'https://api.elpais.com/ws/LoteriaNinoPremiados?n=12345')
})

test('check-prizes - la caché no evita registrar la comprobación en el décimo', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../../../supabase/functions/check-prizes/index.ts'), 'utf8')
  const cacheBlock = source.slice(source.indexOf('const cached = cache.get(cacheKey)'), source.indexOf('// Consulta en vivo'))
  assert.match(cacheBlock, /recordAndRespond\(/)
  assert.match(source, /AbortSignal\.timeout\(ELPAIS_FETCH_TIMEOUT_MS\)/)
})
