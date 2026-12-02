import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildExternalPrizeCheckLinks,
  formatPrizeCheckSource,
} from '../prizeCheckSources.ts'

test('formatPrizeCheckSource - etiquetas legibles de las fuentes', () => {
  assert.equal(formatPrizeCheckSource('elpais'), 'El País')
  assert.equal(formatPrizeCheckSource('historico_oficial'), 'Archivo Oficial Histórico')
  assert.equal(formatPrizeCheckSource('rtve_pclemente'), 'RTVE (fuente de respaldo, provisional)')
  assert.equal(formatPrizeCheckSource('SIMULACION'), 'Simulación')
  assert.equal(formatPrizeCheckSource(null), 'oficial')
  assert.equal(formatPrizeCheckSource('', 'elpais'), 'elpais')
})

test('buildExternalPrizeCheckLinks - Navidad: RTVE y El Mundo con el número a 5 cifras', () => {
  const links = buildExternalPrizeCheckLinks({ number: '1234', drawType: 'NAVIDAD', drawDate: '2026-12-22' })
  assert.deepEqual(links.map((l) => l.label), ['Comprobar en RTVE', 'Comprobar en El Mundo'])
  assert.equal(links[0].url, 'https://www.rtve.es/loterias/loteria-navidad/')
  assert.equal(
    links[1].url,
    'https://www.elmundo.es/loterias/loteria-navidad/comprobar-loteria.html?nlot=01234&importe=20'
  )
})

test('buildExternalPrizeCheckLinks - El Niño: solo RTVE', () => {
  const links = buildExternalPrizeCheckLinks({ number: '06703', drawType: 'EL_NINO', drawDate: '2027-01-06' })
  assert.deepEqual(links, [{ label: 'Comprobar en RTVE', url: 'https://www.rtve.es/loterias/loteria-nino/' }])
})

test('buildExternalPrizeCheckLinks - número no válido no genera enlace de El Mundo', () => {
  const links = buildExternalPrizeCheckLinks({ number: 'abc', drawType: 'NAVIDAD' })
  assert.equal(links.length, 1)
})
