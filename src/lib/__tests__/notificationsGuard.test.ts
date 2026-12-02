import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const ROOT_DIR = resolve(import.meta.dirname, '../../..')
const SRC_DIR = resolve(ROOT_DIR, 'src')

function listSourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__' || entry === '__fixtures__') continue
      files.push(...listSourceFiles(full))
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(full)
    }
  }
  return files
}

test('notificationsGuard - el cliente no inserta notificaciones directamente (AGENTS.md §5)', () => {
  const offenders: string[] = []
  for (const file of listSourceFiles(SRC_DIR)) {
    const source = readFileSync(file, 'utf8')
    if (/from\(\s*['"]notifications['"]\s*\)\s*\.insert\(/.test(source)) {
      offenders.push(relative(ROOT_DIR, file))
    }
  }
  assert.deepEqual(
    offenders,
    [],
    'Las notificaciones a otros usuarios deben crearse con RPCs (notify_custody_signed, request_custody_signature, etc.)',
  )
})

test('notificationsGuard - los avisos de firma usan las RPC del servidor', () => {
  const legal = readFileSync(resolve(SRC_DIR, 'components/tickets/LegalCertificationTab.tsx'), 'utf8')
  const handwritten = readFileSync(resolve(SRC_DIR, 'components/tickets/HandwrittenSignatureTab.tsx'), 'utf8')

  assert.match(legal, /rpc\('notify_custody_signed'/)
  assert.match(legal, /rpc\('request_custody_signature'/)
  assert.match(handwritten, /rpc\('notify_custody_signed'/)
})

test('writeGuard - el cliente no modifica décimos ni crea o borra participaciones e invitaciones directamente', () => {
  const forbidden: Array<[RegExp, string]> = [
    [/from\(\s*['"]tickets['"]\s*\)\s*\.(update|insert|upsert)\(/, 'tickets.update/insert (usa RPC)'],
    [/from\(\s*['"]ownership_shares['"]\s*\)\s*\.(insert|upsert|delete)\(/, 'ownership_shares.insert/delete (usa RPC)'],
    [/from\(\s*['"]pending_invites['"]\s*\)\s*\.(insert|upsert|delete)\(/, 'pending_invites.insert/delete (usa RPC)'],
    [/\.update\(\s*\{[^}]*prize_paid_confirmed/, 'cobros: usa set_owner_prize_collected o confirm_prize_payout_received'],
  ]
  const offenders: string[] = []
  for (const file of listSourceFiles(SRC_DIR)) {
    if (file.endsWith('database.types.ts')) continue
    const source = readFileSync(file, 'utf8')
    for (const [re, label] of forbidden) {
      if (re.test(source)) offenders.push(`${relative(ROOT_DIR, file)} -> ${label}`)
    }
  }
  assert.deepEqual(offenders, [], 'Estas escrituras las protege el servidor (AGENTS.md §5)')
})

test('migraciones de seguridad - cada migración nueva incluye su bloque ROLLBACK (AGENTS.md §4.6)', () => {
  const dir = resolve(ROOT_DIR, 'supabase/migrations')
  const missing = readdirSync(dir)
    .filter((f) => f.endsWith('.sql') && f >= '20261202')
    .filter((f) => !readFileSync(join(dir, f), 'utf8').includes('-- ROLLBACK:'))
  assert.deepEqual(missing, [])
})
