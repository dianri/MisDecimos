import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  fallbackFiles,
  fallbackPrizeCents,
  isElPaisGraceOver,
  parseFallbackList,
  parseFallbackStatus,
} from '../../../supabase/functions/check-prizes/fallbackFeed.ts'

// Respuesta real de LoteriaNavidadCurrentStatus.json del 02-12-2026
const CURRENT_STATUS_PRESEASON = {
  year: 2026,
  status: 0,
  state: 'not_started',
  message: 'El sorteo aún no ha comenzado.',
  drawDate: '2026-12-22T09:00:00+01:00',
  timezone: 'Europe/Madrid',
  error: 0,
}

function bigList(extra: Record<string, string>, meta: Record<string, string>) {
  const list: Record<string, string> = { ...meta }
  for (let n = 2; n < 100000; n += 10) list[String(n)] = '200' // reintegros: 200 €/billete
  return { ...list, ...extra }
}

test('fallbackFiles - Navidad y El Niño', () => {
  assert.deepEqual(fallbackFiles('NAVIDAD', '2026-12-22'), {
    status: 'LoteriaNavidadCurrentStatus.json',
    list: 'LoteriaNavidad.json',
  })
  assert.equal(fallbackFiles('EL_NINO', '2027-01-06').list, 'LoteriaElNino.json')
})

test('parseFallbackStatus - pretemporada, en curso, terminado y año equivocado', () => {
  assert.deepEqual(parseFallbackStatus(CURRENT_STATUS_PRESEASON, 2026), { kind: 'not_started' })
  assert.deepEqual(parseFallbackStatus({ ...CURRENT_STATUS_PRESEASON, status: 1 }, 2026), { kind: 'in_progress' })
  assert.deepEqual(parseFallbackStatus({ ...CURRENT_STATUS_PRESEASON, status: 2 }, 2026), { kind: 'ready', status: 2 })
  assert.equal(parseFallbackStatus(CURRENT_STATUS_PRESEASON, 2027).kind, 'unavailable')
  assert.equal(parseFallbackStatus({ ...CURRENT_STATUS_PRESEASON, error: 1 }, 2026).kind, 'unavailable')
  assert.equal(parseFallbackStatus(null, 2026).kind, 'unavailable')
})

test('parseFallbackList - rechaza el listado del año anterior (sin campo year, como hoy)', () => {
  // Hoy LoteriaNavidad.json contiene Navidad 2025 con status "4" y SIN year
  const legacy = bigList({ '79432': '4000000' }, { status: '4' })
  const r = parseFallbackList(legacy, 2026)
  assert.equal(r.ok, false)
})

test('parseFallbackList - convierte euros por billete en céntimos por décimo', () => {
  const doc = bigList({ '79432': '4000000', '5': '1000', '32': '1200' }, { status: '2', year: '2026' })
  const r = parseFallbackList(doc, 2026)
  assert.equal(r.ok, true)
  if (!r.ok) return
  assert.equal(r.status, 2)
  assert.equal(fallbackPrizeCents(r.prizes, '79432'), 40_000_000) // 400.000 € por décimo
  assert.equal(fallbackPrizeCents(r.prizes, '00005'), 10_000) // 100 €
  assert.equal(fallbackPrizeCents(r.prizes, '32'), 12_000) // 120 €
  assert.equal(fallbackPrizeCents(r.prizes, '00002'), 2_000) // reintegro 20 €
  assert.equal(fallbackPrizeCents(r.prizes, '00001'), 0)
})

test('parseFallbackList - rechaza listados incompletos o con importes no válidos', () => {
  assert.equal(parseFallbackList(bigList({}, { status: '1', year: '2026' }), 2026).ok, false)
  assert.equal(parseFallbackList({ status: '2', year: '2026', '1': '200' }, 2026).ok, false)
  assert.equal(parseFallbackList(bigList({ '7': 'x' }, { status: '2', year: '2026' }), 2026).ok, false)
})

test('isElPaisGraceOver - 30 minutos desde el inicio del sorteo', () => {
  const start = new Date('2026-12-22T09:00:00+01:00')
  assert.equal(isElPaisGraceOver(new Date('2026-12-22T09:29:00+01:00'), start), false)
  assert.equal(isElPaisGraceOver(new Date('2026-12-22T09:30:00+01:00'), start), true)
})

test('check-prizes - orden de fuentes: El País, respaldo y, solo si ambas fallan, SOURCES_UNAVAILABLE', () => {
  const source = readFileSync(
    resolve(import.meta.dirname, '../../../supabase/functions/check-prizes/index.ts'),
    'utf8'
  )
  assert.match(source, /useFallback\(/)
  assert.match(source, /'provisional'/)
  // SOURCES_UNAVAILABLE solo se responde desde useFallback, tras fallar el respaldo
  const occurrences = source.split("code: 'SOURCES_UNAVAILABLE'").length - 1
  assert.equal(occurrences, 1)
  const useFallbackBody = source.slice(source.indexOf('const useFallback'), source.indexOf('// Consulta en vivo'))
  assert.match(useFallbackBody, /sourcesUnavailable\(/)
  assert.match(useFallbackBody, /loadFallback\(\)/)
})
