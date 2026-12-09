import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ACCOUNT_DELETION_EXPLANATION,
  describeBlockingTicket,
  isDeletionConfirmWord,
  parseAccountDeletionResult,
  parseAccountDeletionStatus,
  scheduledDeletionMessage,
} from '../accountDeletion.ts'

const root = resolve(import.meta.dirname, '../../..')
const read = (rel: string) => readFileSync(resolve(root, rel), 'utf8')

test('isDeletionConfirmWord - exige escribir ELIMINAR (sin importar mayúsculas ni espacios)', () => {
  assert.equal(isDeletionConfirmWord('ELIMINAR'), true)
  assert.equal(isDeletionConfirmWord('  eliminar '), true)
  assert.equal(isDeletionConfirmWord('ELIMINA'), false)
  assert.equal(isDeletionConfirmWord(''), false)
})

test('parseAccountDeletionResult - eliminada al momento o aplazada con los décimos pendientes', () => {
  const deleted = parseAccountDeletionResult({ status: 'deleted', deleted_ticket_ids: ['a', 'b'], kept_tickets: 1 })
  assert.deepEqual(deleted, { status: 'deleted', deleted_ticket_ids: ['a', 'b'], kept_tickets: 1 })

  const scheduled = parseAccountDeletionResult({
    status: 'scheduled',
    requested_at: '2026-12-09T10:00:00Z',
    blocking_tickets: [
      { ticket_id: 't1', number: '12345', draw_name: 'Navidad', draw_date: '2026-12-22', reason: 'SORTEO_PENDIENTE' },
      null,
    ],
  })
  assert.equal(scheduled.status, 'scheduled')
  if (scheduled.status === 'scheduled') {
    assert.equal(scheduled.blocking_tickets.length, 1)
    assert.equal(describeBlockingTicket(scheduled.blocking_tickets[0]), 'Décimo 12345 (Navidad): el sorteo aún no se ha celebrado o comprobado')
  }
  assert.deepEqual(parseAccountDeletionStatus(null), { requested_at: null, blocking_tickets: [] })
  assert.match(
    describeBlockingTicket({ ticket_id: 'x', number: '00001', draw_name: null, draw_date: null, reason: 'PREMIO_PENDIENTE' }),
    /premio/,
  )
})

test('textos - explican qué se borra, qué se conserva y el aplazamiento', () => {
  const text = ACCOUNT_DELETION_EXPLANATION.join(' ')
  for (const w of ['se borran', 'se conservan', 'PDF del acuerdo', 'se aplaza', 'cancelar']) {
    assert.ok(text.toLowerCase().includes(w.toLowerCase()), `falta «${w}»`)
  }
  assert.match(scheduledDeletionMessage(1), /1 décimo compartido pendiente/)
  assert.match(scheduledDeletionMessage(3), /3 décimos compartidos pendientes/)
})

test('migración - aplazamiento, avisos, archivo bloqueado, bloqueo de acceso y proceso diario', () => {
  const sql = read('supabase/migrations/20261209150000_self_service_account_deletion.sql')
  for (const w of [
    'request_account_deletion',
    'cancel_account_deletion',
    'get_account_deletion_status',
    'process_account_deletions',
    "'ACCOUNT_DELETION_REQUESTED'",
    "'ACCOUNT_DELETED'",
    "'ACCOUNT_DELETION_CANCELLED'",
    'account_deletion_archive',
    "interval '5 years'",
    "banned_until = 'infinity'",
    'delete from auth.identities',
    "cron.schedule('process-account-deletions'",
    '-- ROLLBACK:',
  ]) {
    assert.ok(sql.includes(w), `falta «${w}»`)
  }
  // Las funciones internas no son accesibles desde la app; las de usuario, solo con sesión.
  assert.match(sql, /revoke execute on function public\._execute_account_deletion\(uuid\) from public, anon, authenticated/)
  assert.match(sql, /revoke execute on function public\.process_account_deletions\(\) from public, anon, authenticated/)
  assert.match(sql, /revoke all on public\.account_deletion_archive from public, anon, authenticated/)
  assert.match(sql, /grant execute on function public\.request_account_deletion\(\) to authenticated/)
  // El nombre se conserva para los partícipes: la eliminación no lo cambia (solo la purga a 5 años).
  const exec = sql.slice(sql.indexOf('create or replace function public._execute_account_deletion'), sql.indexOf('create or replace function public._account_deletion_blocking_json'))
  assert.doesNotMatch(exec, /display_name\s*=/)
})

test('Perfil - usa la eliminación automática en lugar del correo', () => {
  const profile = read('src/pages/ProfilePage.tsx')
  assert.match(profile, /<AccountDeletionCard/)
  assert.doesNotMatch(profile, /buildAccountDeletionMailto/)
  const card = read('src/components/profile/AccountDeletionCard.tsx')
  assert.match(card, /rpc\('request_account_deletion'\)/)
  assert.match(card, /rpc\('cancel_account_deletion'\)/)
  assert.match(card, /rpc\('get_account_deletion_status'\)/)
})
