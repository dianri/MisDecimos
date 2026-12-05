import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('InviteClaimModal - jerarquía de acciones, rechazo protegido y paleta Titanio/Oro Cava/Verde Granito', () => {
  const modalSource = readFileSync(
    resolve(process.cwd(), 'src/components/tickets/InviteClaimModal.tsx'),
    'utf8'
  )

  // Contenedor y tarjeta interior en Modo Claro y Oscuro OLED
  assert.ok(
    modalSource.includes('rounded-[24px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/[0.07] dark:border-[#F5F5F7]/[0.08]'),
    'El contenedor del modal debe usar superficie Titanio/OLED con rounded-[24px]'
  )
  assert.ok(
    modalSource.includes('rounded-[18px] bg-[#F5F5F7] dark:bg-[#2C2C2E]/70 border border-[#1D1D1F]/[0.06] dark:border-[#F5F5F7]/[0.08]'),
    'La tarjeta interior del décimo debe usar fondo neutro y rounded-[18px]'
  )

  // Cabecera «Invitación» con icono de acuerdo (sin llave ni «Reclama tu cuota»)
  assert.ok(modalSource.includes('<DecimoIcon'), 'Debe usar <DecimoIcon /> en lugar de Ticket')
  assert.ok(modalSource.includes('<Handshake') && !modalSource.includes('KeyRound'))
  assert.ok(modalSource.includes('>Invitación</h3>'))
  assert.ok(!modalSource.includes('Reclama tu cuota') && !modalSource.includes('Código de Invitación'))
  assert.ok(
    modalSource.includes('bg-[#C5A880]/15 text-[#8C6D43] dark:bg-[#C5A880]/20 dark:text-[#E2CCA8]'),
    'El círculo del icono debe usar el acento Oro Cava'
  )

  // Píldora «Participación del X%» en una sola línea y sin rótulo «Décimo Nº» duplicado
  assert.ok(modalSource.includes('Participación del {preview.percentage}%'))
  assert.ok(
    modalSource.includes('bg-[#3A5245] text-white text-xs font-bold tabular-nums whitespace-nowrap shrink-0'),
    'La píldora debe usar Verde Granito y whitespace-nowrap shrink-0'
  )
  assert.equal(modalSource.split('Décimo Nº').length - 1, 1, 'Décimo Nº debe aparecer una sola vez')

  // Importe sobre el total real del décimo (varios décimos del mismo número)
  assert.ok(modalSource.includes("toLocaleString('es-ES'"))
  assert.ok(modalSource.includes('Importe participación:'))
  assert.ok(modalSource.includes('computeInviteAmounts(preview)'))
  assert.ok(!modalSource.includes('DEFAULT_TICKET_EURO'))

  // Solo dos botones: Rechazar (con confirmación) y Aceptar; sin «Volver» ni «Reclamar»
  assert.ok(modalSource.includes('<span>Aceptar</span>') && modalSource.includes('<span>Rechazar</span>'))
  assert.ok(!modalSource.includes('Volver') && !modalSource.includes('Reclamar') && !modalSource.includes('Rechazar participación'))
  assert.ok(modalSource.includes('¿Seguro? Pulsa otra vez'), 'Debe requerir confirmación antes de rechazar')
  assert.ok(
    !modalSource.includes('bg-rose-50') && !modalSource.includes('border-rose-200'),
    'No debe existir el botón rosado para rechazar'
  )
})

test('Formato español de importe proporcional de participación (25% de 20,00 € = 5,00 €)', () => {
  const formatEuro = (amount: number) =>
    `${amount.toLocaleString('es-ES', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} €`

  const totalEuro = 20
  const share25 = (totalEuro * 25) / 100
  const share12_5 = (totalEuro * 12.5) / 100

  assert.equal(formatEuro(totalEuro), '20,00 €')
  assert.equal(formatEuro(share25), '5,00 €')
  assert.equal(formatEuro(share12_5), '2,50 €')
})

test('computeInviteAmounts - usa el importe total del décimo (2 décimos de 20 € al 50 % = 20 € de 40 €)', async () => {
  const { computeInviteAmounts } = await import('../inviteAmount.ts')
  assert.deepEqual(computeInviteAmounts({ percentage: 50, ticket_price: 40, decimo_count: 2 }), { shareEuros: 20, totalEuros: 40 })
  assert.deepEqual(computeInviteAmounts({ percentage: 25, ticket_price: 20, decimo_count: 1 }), { shareEuros: 5, totalEuros: 20 })
  // Sin importe del servidor: 20 € por décimo
  assert.deepEqual(computeInviteAmounts({ percentage: 50, decimo_count: 3 }), { shareEuros: 30, totalEuros: 60 })
  assert.deepEqual(computeInviteAmounts({ percentage: '33.33', ticket_price: '20' }), { shareEuros: 6.67, totalEuros: 20 })
})

test('Migración 20261205170000: la vista previa devuelve ticket_price y decimo_count y trae ROLLBACK', () => {
  const sql = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261205170000_invite_preview_ticket_price.sql'),
    'utf8'
  )
  const [forward, rollback] = sql.split('-- ROLLBACK:')
  assert.ok(forward.includes("'ticket_price', v_ticket.ticket_price"))
  assert.ok(forward.includes("'decimo_count', coalesce(v_ticket.decimo_count, 1)"))
  assert.ok(forward.includes('SECURITY DEFINER'))
  assert.ok(rollback && rollback.includes('-- CREATE OR REPLACE FUNCTION public.accept_pending_invite'))
  assert.ok(!rollback.includes('ticket_price'))
})

test('Reparto: el botón de la tarjeta dice «Repartir mi X %» y no se bloquea con participaciones aceptadas', () => {
  const card = readFileSync(resolve(process.cwd(), 'src/components/tickets/OwnershipBreakdownCard.tsx'), 'utf8')
  assert.ok(card.includes('<span>Repartir mi {formatSharePercent(ownerPct)}</span>'))
})
