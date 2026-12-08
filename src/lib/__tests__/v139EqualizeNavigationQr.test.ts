import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { needsEqualization, buildShareChangeHistory } from '../sharingRules.ts'
import { computeShareQrSize } from '../shareBatchHelper.ts'
import { buildEqualizeSharesConfirmConfig } from '../confirmDialogs.ts'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

test('needsEqualization reproduce el cálculo de equalize_ticket_shares', () => {
  // 50/25/25 → no es igual
  assert.equal(needsEqualization(50, [25, 25]), true)
  // 33.34/33.33/33.33 → ya es igual (el resto es del propietario)
  assert.equal(needsEqualization(33.34, [33.33, 33.33]), false)
  // Propietario fuera (0 %) y partes iguales
  assert.equal(needsEqualization(0, [50, 50]), false)
  // Propietario fuera pero partes distintas
  assert.equal(needsEqualization(0, [60, 40]), true)
  // 40/10/25/25 → hay que igualar
  assert.equal(needsEqualization(40, [10, 25, 25]), true)
  // Sin participaciones no hay nada que igualar
  assert.equal(needsEqualization(100, []), false)
  // 25 × 4
  assert.equal(needsEqualization(25, [25, 25, 25]), false)
})

test('el reparto igualado aparece en el historial del acuerdo', () => {
  const items = buildShareChangeHistory([
    {
      action: 'REPARTO_IGUALADO',
      created_at: '2026-12-08T10:00:00Z',
      percentage: 100,
      metadata: { each_percentage: 33.33, recipients: 3 },
    },
  ])
  assert.equal(items.length, 1)
  assert.equal(items[0].event_type, 'SHARES_EQUALIZED')
  assert.match(items[0].detail, /3 partes/)
  assert.match(items[0].detail, /firmas existentes siguen siendo válidas/)
})

test('confirmación de repartir a partes iguales', () => {
  const cfg = buildEqualizeSharesConfirmConfig(3)
  assert.equal(cfg.title, 'Repartir a partes iguales')
  assert.match(cfg.description, /3 en total/)
  assert.match(cfg.description, /no hará falta volver a firmar/)
})

test('tarjeta del propietario: deslizar para repartir; invitaciones: deslizar para eliminar', () => {
  const card = read('src/components/tickets/OwnershipBreakdownCard.tsx')
  assert.match(card, /actionLabel=\{canEqualize \? 'Repartir a partes iguales' : null\}/)
  assert.match(card, /supabase\.rpc\('equalize_ticket_shares'/)
  assert.match(card, /actionTone="gold"/)
  assert.match(card, /actionLabel=\{ticketStatus !== 'LIQUIDADO' \? 'Eliminar' : null\}/)
  // El botón visible «Eliminar» de la invitación ya no existe
  assert.doesNotMatch(card, /aria-label=\{`Eliminar \$\{inviteDisplayName\}`\}/)
  const migration = read('supabase/migrations/20261208120000_equalize_ticket_shares.sql')
  assert.match(migration, /revoke execute on function public\.equalize_ticket_shares\(uuid\) from public, anon/i)
  assert.match(migration, /-- ROLLBACK:/)
})

test('volver desde el detalle conserva la pestaña aunque se haya pulsado la casita antes', () => {
  const page = read('src/pages/TicketsPage.tsx')
  assert.match(page, /if \(resetFilterTrigger !== lastResetTriggerRef\.current\)/)
  assert.doesNotMatch(page, /if \(resetFilterTrigger > 0\)/)
  // La pestaña guardada al abrir el detalle manda sobre ?tab=participaciones
  const init = page.indexOf('const [activeFilter, setActiveFilter]')
  const ret = page.indexOf('pendingReturnStateRef.current?.filter) return', init)
  const urlFilter = page.indexOf("searchParams.get('filter')", init)
  assert.ok(ret > init && ret < urlFilter)
  const shell = read('src/components/layout/AppShell.tsx')
  assert.match(shell, /clearTicketsReturnState\(\)\n\s+navigateTo\(\{ tab: 'billetes', ticketId: null \}\)/)
})

test('el QR se ajusta a la altura disponible', () => {
  // Pantalla amplia: tamaño completo
  assert.equal(computeShareQrSize({ viewportHeight: 900, fixedHeight: 400 }), 180)
  // Pantalla baja con muchas partes fijas: se encoge
  assert.equal(computeShareQrSize({ viewportHeight: 640, fixedHeight: 430 }), 146)
  // Nunca por debajo del mínimo legible
  assert.equal(computeShareQrSize({ viewportHeight: 400, fixedHeight: 500 }), 112)
  assert.equal(computeShareQrSize({ viewportHeight: 0, fixedHeight: 100 }), 180)
  const modal = read('src/components/tickets/ShareInviteModal.tsx')
  assert.match(modal, /size=\{qrSize\}/)
  assert.match(modal, /flex-nowrap overflow-x-auto/)
  assert.doesNotMatch(modal, /justify-center gap-1\.5 flex-wrap/)
})
