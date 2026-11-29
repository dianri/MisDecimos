import test from 'node:test'
import assert from 'node:assert/strict'
import { resolvePrizeBannerTypography } from '../ticketCardHelper.ts'

test('resolvePrizeBannerTypography - importe corto (< 100 EUR, ej. 6,67 EUR) usa tipografia en linea', () => {
  const layout = resolvePrizeBannerTypography(667)
  assert.equal(layout.tier, 'short')
  assert.equal(layout.isStacked, false)
  assert.ok(layout.amountClass.includes('text-base'))
  assert.ok(layout.amountClass.includes('tabular-nums'))
})

test('resolvePrizeBannerTypography - importe medio (100 a 9.999,99 EUR, ej. 1.000,00 EUR) ajusta compacto en 360px', () => {
  const layout = resolvePrizeBannerTypography(100_000)
  assert.equal(layout.tier, 'medium')
  assert.equal(layout.isStacked, false)
  assert.ok(layout.amountClass.includes('text-sm'))
  assert.ok(layout.amountClass.includes('tabular-nums'))
})

test('resolvePrizeBannerTypography - importes grandes (>= 10.000 EUR: 40.000, 125.000, 400.000 EUR) apilan Has ganado arriba', () => {
  for (const cents of [4_000_000, 12_500_000, 40_000_000]) {
    const layout = resolvePrizeBannerTypography(cents)
    assert.equal(layout.tier, 'large')
    assert.equal(layout.isStacked, true)
    assert.ok(layout.prefixClass.includes('text-xs'))
    assert.ok(layout.amountClass.includes('text-base'))
    assert.ok(layout.amountClass.includes('font-extrabold'))
    assert.ok(layout.amountClass.includes('tabular-nums'))
  }
})
