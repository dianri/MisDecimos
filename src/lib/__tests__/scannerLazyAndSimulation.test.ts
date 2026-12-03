import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

test('el escáner se carga bajo demanda: ninguna pantalla importa BarcodeScannerModal directamente', () => {
  for (const f of ['src/pages/TicketsPage.tsx', 'src/components/tickets/TicketFormModal.tsx']) {
    const src = read(f)
    assert.ok(src.includes('LazyBarcodeScannerModal'), f)
    assert.ok(!/import \{ BarcodeScannerModal \}/.test(src), f)
  }
  const lazy = read('src/components/tickets/LazyBarcodeScannerModal.tsx')
  assert.ok(lazy.includes("import type { BarcodeScannerModalProps } from './BarcodeScannerModal'"))
  assert.ok(lazy.includes("import('./BarcodeScannerModal')"))
  assert.ok(lazy.includes('No se ha podido cargar el escáner'))
})

test('html5-qrcode va en su propio chunk, separado del QR de invitaciones', () => {
  const vite = read('vite.config.ts')
  assert.match(vite, /includes\('html5-qrcode'\)\)\s*\{\s*return 'vendor-scanner'/)
  assert.match(vite, /includes\('qrcode\.react'\)\)\s*\{\s*return 'vendor-qrcode'/)
})

test('los avisos de una simulación de premio se marcan como simulación', () => {
  const file = readdirSync(resolve(process.cwd(), 'supabase/migrations')).find((f) =>
    f.endsWith('_prize_simulation_notification_label.sql')
  )
  assert.ok(file)
  const sql = read(`supabase/migrations/${file}`)
  const body = sql.slice(0, sql.indexOf('-- ROLLBACK:'))
  assert.ok(body.includes("v_is_simulation boolean := coalesce(p_check_source, '') = 'simulacion'"))
  assert.ok(body.includes("'🧪 Simulación: '"))
  assert.ok(body.includes("'SIMULACIÓN, no es un premio real. '"))
  assert.ok(body.includes("'simulated', v_is_simulation"))
  assert.ok(sql.includes('-- ROLLBACK:'))
})
