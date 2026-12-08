import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  computeShareGuideProgress,
  findNextSendableInviteIndex,
  resolveUnavailableInviteIds,
} from '../shareBatchHelper.ts'
import { visibleOwnerPercent } from '../sharingRules.ts'
import { canEditTicketFromList } from '../cardQuickActions.ts'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
const invites = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

test('compartir paso a paso: salta las reclamadas y las ya enviadas', () => {
  // a y b reclamadas con el QR: desde a se pasa a c
  assert.equal(findNextSendableInviteIndex(invites, new Set(), new Set(['a', 'b']), 0), 2)
  // c enviada: queda d
  assert.equal(findNextSendableInviteIndex(invites, new Set(['c']), new Set(['a', 'b']), 2), 3)
  // todo resuelto
  assert.equal(findNextSendableInviteIndex(invites, new Set(['c', 'd']), new Set(['a', 'b']), 3), null)
  // vuelve al principio si quedan pendientes atrás
  assert.equal(findNextSendableInviteIndex(invites, new Set(['b', 'c', 'd']), new Set(), 3), 0)
})

test('compartir paso a paso: progreso y fin', () => {
  const p = computeShareGuideProgress(invites, new Set(['c']), new Set(['a', 'b']))
  assert.deepEqual(p, { done: 3, total: 4, percent: 75, allDone: false })
  assert.equal(computeShareGuideProgress(invites, new Set(['c', 'd']), new Set(['a', 'b'])).allDone, true)
})

test('invitaciones no disponibles: las que ya no están pendientes en la última carga', () => {
  const ids = resolveUnavailableInviteIds(invites, [
    { id: 'a', status: 'ACEPTADA' },
    { id: 'b', status: 'PENDIENTE' },
    { id: 'c', status: 'RECHAZADA' },
  ])
  assert.deepEqual(ids, ['a', 'c'])
})

test('reparto exacto: el propietario ve el mismo porcentaje que los demás', () => {
  assert.equal(visibleOwnerPercent(33.34, [33.33, 33.33]), 33.33)
  assert.equal(visibleOwnerPercent(16.7, [16.66, 16.66, 16.66, 16.66, 16.66]), 16.66)
  assert.equal(visibleOwnerPercent(0.01, [33.33, 33.33, 33.33]), 0)
  assert.equal(visibleOwnerPercent(50, [50]), 50)
  // reparto no igualitario (recuperó una invitación): se muestra el real
  assert.equal(visibleOwnerPercent(50, [25, 25]), 50)
  assert.equal(visibleOwnerPercent(100, []), 100)
})

test('editar décimo: solo propietario, sin participaciones aceptadas, sin firma ni comprobación', () => {
  const base = {
    ticketId: 't1',
    isOwner: true,
    status: 'PENDIENTE',
    lastCheckedAt: null,
    shares: [{ ticket_id: 't1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 100 }],
    isSigned: false,
  }
  assert.equal(canEditTicketFromList(base), true)
  assert.equal(canEditTicketFromList({ ...base, isOwner: false }), false)
  assert.equal(canEditTicketFromList({ ...base, isSigned: true }), false)
  assert.equal(canEditTicketFromList({ ...base, lastCheckedAt: '2026-12-22T10:00:00Z' }), false)
  assert.equal(canEditTicketFromList({ ...base, status: 'VALIDADO' }), false)
  assert.equal(
    canEditTicketFromList({
      ...base,
      shares: [...base.shares, { ticket_id: 't1', role: 'PARTICIPANTE', status: 'ACEPTADA', percentage: 50 }],
    }),
    false
  )
  // invitaciones pendientes o participaciones renunciadas no lo impiden
  assert.equal(
    canEditTicketFromList({
      ...base,
      shares: [...base.shares, { ticket_id: 't1', role: 'PARTICIPANTE', status: 'RENUNCIADA', percentage: 0 }],
    }),
    true
  )
})

test('migración v1.38.0: reparto truncado, recálculo exacto y edición protegida en servidor', () => {
  const sql = read('supabase/migrations/20261208090000_exact_split_and_ticket_edit.sql')
  assert.match(sql, /v_base_part := trunc\(v_total_avail \/ p_parts_count, 2\)/)
  assert.match(sql, /v_owner_part := v_total_avail - \(v_base_part \* v_invites_to_create\)/)
  assert.match(sql, /v_each := trunc\(v_pool \/ v_recipients, 2\)/)
  assert.match(sql, /create or replace function public\.update_ticket_details/)
  assert.match(sql, /can_edit_ticket_details\(p_ticket_id\)/)
  assert.match(sql, /'DECIMO_EDITADO'/)
  assert.match(sql, /revoke execute on function public\.update_ticket_details\([^)]*\) from public, anon/)
  assert.match(sql, /-- ROLLBACK:/)
})

test('tarjeta deslizable: Eliminar arriba y Editar abajo cuando se puede editar', () => {
  const src = read('src/components/tickets/SwipeableTicketCard.tsx')
  assert.match(src, /aria-label="Editar décimo"/)
  assert.ok(src.indexOf('aria-label="Eliminar décimo"') < src.indexOf('aria-label="Editar décimo"'))
  const page = read('src/pages/TicketsPage.tsx')
  assert.match(page, /allowEdit=\{itemCanEdit\}/)
  const form = read('src/components/tickets/TicketFormModal.tsx')
  assert.match(form, /supabase\.rpc\('update_ticket_details'/)
  assert.match(form, /'Editar décimo'/)
})

test('modal de compartir: guía «elige una sola persona», barra de progreso y «Reclamada»', () => {
  const src = read('src/components/tickets/ShareInviteModal.tsx')
  assert.match(src, /elige una sola persona en WhatsApp/)
  assert.match(src, /role="progressbar"/)
  assert.match(src, /· Reclamada/)
  assert.match(src, /· Enviada/)
  assert.match(src, /if \(isActiveUnavailable\) return/)
  const page = read('src/pages/TicketDetailPage.tsx')
  assert.match(page, /unavailableIds=\{shareModalUnavailableIds\}/)
})
