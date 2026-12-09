import test from 'node:test'
import assert from 'node:assert/strict'
import {
  allocateShareCents,
  ownerShareCents,
  participantShareCents,
  userShareCents,
} from '../shareAmountAllocation.ts'
import { resolveTicketCardPresentation } from '../ticketCardHelper.ts'
import { buildPrizesSummary } from '../prizesSummary.ts'
import { isNotificationTicketUnavailable, isWaiverRequestActionable } from '../renouncedAlerts.ts'
import { buildCancelAllInvitesConfirmConfig, buildOwnerPrizeCollectedConfirmConfig } from '../confirmDialogs.ts'

test('allocateShareCents - 3 partes iguales de 20 € cuadran al céntimo (antes 20,01 €)', () => {
  const alloc = allocateShareCents(2000, [
    { id: 'owner', percentage: 33.34, isOwner: true },
    { id: 'p1', percentage: 33.33, isOwner: false },
    { id: 'p2', percentage: 33.33, isOwner: false },
  ])
  assert.equal(alloc.get('p1'), 666)
  assert.equal(alloc.get('p2'), 666)
  assert.equal(alloc.get('owner'), 668)
  assert.equal([...alloc.values()].reduce((a, b) => a + b, 0), 2000)
})

test('allocateShareCents - la suma cuadra con cualquier reparto y premio', () => {
  const totals = [2000, 2001, 9999, 40_000_000, 125_000, 1]
  const splits = [
    [50, 25, 25],
    [33.34, 33.33, 33.33],
    [14.3, 14.29, 14.29, 14.28, 14.28, 14.28, 14.28],
    [10.01, 9.99, 80],
    [100],
  ]
  for (const total of totals) {
    for (const split of splits) {
      const slices = split.map((pct, i) => ({ id: String(i), percentage: pct, isOwner: i === 0 }))
      const alloc = allocateShareCents(total, slices)
      const sum = [...alloc.values()].reduce((a, b) => a + b, 0)
      assert.equal(sum, total, `total ${total} reparto ${split.join('/')}`)
      for (const v of alloc.values()) assert.ok(v >= 0)
    }
  }
})

test('participantShareCents y ownerShareCents - redondeo a la baja y absorción del resto', () => {
  assert.equal(participantShareCents(2000, 33.33), 666)
  assert.equal(participantShareCents(2000, 25), 500)
  assert.equal(participantShareCents(0, 50), 0)
  assert.equal(ownerShareCents(2000, 33.34, [33.33, 33.33]), 668)
  // Con una porción pendiente del 66,66 % (vista del partícipe)
  assert.equal(ownerShareCents(2000, 33.34, [66.66]), 667)
  assert.equal(ownerShareCents(2000, 100, []), 2000)
})

test('userShareCents - partícipe a la baja; depositario sin datos del resto usa redondeo normal', () => {
  assert.equal(userShareCents({ totalCents: 2000, percentage: 33.33, isOwner: false }), 666)
  assert.equal(userShareCents({ totalCents: 2000, percentage: 33.34, isOwner: true }), 667)
  assert.equal(
    userShareCents({ totalCents: 2000, percentage: 33.34, isOwner: true, otherPercentages: [33.33, 33.33] }),
    666 // v1.39.2: en un reparto igual el propietario ve lo mismo que los demás
  )
  // Reparto no igual: el propietario sigue absorbiendo el resto
  assert.equal(
    userShareCents({ totalCents: 2000, percentage: 50, isOwner: true, otherPercentages: [25, 25] }),
    1000
  )
})

test('resolveTicketCardPresentation - «Has ganado» cuadra con el reparto exacto', () => {
  const owner = resolveTicketCardPresentation({
    prizeAmountCents: 2000, status: 'VALIDADO', userPercentage: 33.34, isOwner: true,
    otherPercentages: [33.33, 33.33],
  })
  const participant = resolveTicketCardPresentation({
    prizeAmountCents: 2000, status: 'VALIDADO', userPercentage: 33.33, isOwner: false,
  })
  assert.equal(owner.userPrizeFormatted, '6,66 €') // v1.39.2: mismo importe visible para todos
  assert.equal(participant.userPrizeFormatted, '6,66 €')
})

test('buildPrizesSummary - el depositario cuenta invitaciones pendientes en el reparto', () => {
  const tickets = [{
    id: 't1', owner_id: 'u1', prize_amount_cents: 2000, status: 'VALIDADO', ticket_price: 20,
    last_checked_at: '2026-12-02T00:00:00Z', draw_date: '2025-12-22', number: '12342',
  }] as never
  const shares = [{ id: 's1', ticket_id: 't1', user_id: 'u1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 33.34, prize_paid_confirmed: false }] as never
  const summary = buildPrizesSummary(tickets, shares, new Set(), 'u1', { t1: [33.33, 33.33] })
  assert.equal(summary.scrutinizedItems[0].userPrizeCents, 666) // v1.39.2
})

test('isNotificationTicketUnavailable - detecta avisos de décimos eliminados', () => {
  const notif = { ticket_id: null, metadata: { ticket_id: 'borrado' } }
  assert.equal(isNotificationTicketUnavailable(notif, new Set(['otro'])), true)
  assert.equal(isNotificationTicketUnavailable(notif, new Set(['borrado'])), false)
  assert.equal(isNotificationTicketUnavailable(notif, null), false)
  assert.equal(isNotificationTicketUnavailable({ ticket_id: null, metadata: {} }, new Set()), false)
})

test('isWaiverRequestActionable - solo con la renuncia todavía pendiente', () => {
  const notif = { type: 'WAIVER_REQUEST', metadata: { share_id: 's1' } }
  assert.equal(isWaiverRequestActionable(notif, new Set(['s1'])), true)
  assert.equal(isWaiverRequestActionable(notif, new Set()), false)
  assert.equal(isWaiverRequestActionable(notif, null), false)
  assert.equal(isWaiverRequestActionable({ type: 'PRIZE_WON', metadata: { share_id: 's1' } }, new Set(['s1'])), false)
})

test('confirmDialogs - singular al cancelar una invitación y confirmación del cobro del depositario', () => {
  assert.ok(buildCancelAllInvitesConfirmConfig(1, 25).description.includes('cancelar la invitación pendiente'))
  assert.ok(buildCancelAllInvitesConfirmConfig(2, 50).description.includes('todas las 2 invitaciones'))
  const mark = buildOwnerPrizeCollectedConfirmConfig(true, '6,68 €')
  const unmark = buildOwnerPrizeCollectedConfirmConfig(false, '6,68 €')
  assert.ok(mark.description.includes('6,68 €') && mark.description.includes('auditoría'))
  assert.equal(unmark.variant, 'danger')
})
