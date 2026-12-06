import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  buildDeleteInviteOptions,
  countSharedWith,
  keepLatestHandwrittenPerSigner,
  pickLatestHandwrittenSignature,
  regeneratedInviteNote,
  resolveListShareButton,
} from '../sharingRules.ts'
import { shouldShowCreateParticipationButton } from '../cardQuickActions.ts'
import { buildSignatureRows } from '../signatureRows.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('«Compartido con X» cuenta aceptadas + pendientes; «No compartido» si ya se comprobó sin compartir', () => {
  assert.equal(countSharedWith(2, 1), 3)
  assert.equal(countSharedWith(-1, 0), 0)
  assert.deepEqual(resolveListShareButton({ sharedWithCount: 3, checked: false }), {
    kind: 'shared',
    label: 'Compartido con 3',
    count: 3,
  })
  assert.equal(resolveListShareButton({ sharedWithCount: 2, checked: true }).label, 'Compartido con 2')
  assert.deepEqual(resolveListShareButton({ sharedWithCount: 0, checked: true }), {
    kind: 'not_shared',
    label: 'No compartido',
  })
  assert.deepEqual(resolveListShareButton({ sharedWithCount: 0, checked: false }), {
    kind: 'share',
    label: 'Compartir',
  })
})

test('«Repartir mi X %» solo aparece sin participaciones y sin comprobar', () => {
  const base = { isOwner: true, ticketStatus: 'PENDIENTE', availablePercentage: 100 }
  assert.equal(shouldShowCreateParticipationButton(base), true)
  assert.equal(shouldShowCreateParticipationButton({ ...base, participationsCount: 1 }), false)
  assert.equal(shouldShowCreateParticipationButton({ ...base, sharingClosed: true }), false)
  assert.equal(shouldShowCreateParticipationButton({ ...base, participationsCount: 0 }), true)
})

test('invitaciones regeneradas y opciones al eliminar (recuperar / repartir)', () => {
  assert.match(regeneratedInviteNote('RECHAZADA') || '', /rechazada/)
  assert.match(regeneratedInviteNote('RENUNCIADA') || '', /renunció/)
  assert.equal(regeneratedInviteNote(null), null)

  const open = buildDeleteInviteOptions({ percentage: 25, acceptedParticipants: 2, pendingInvites: 2, sharingClosed: false })
  assert.deepEqual(open.map((o) => o.mode), ['recuperar', 'repartir'])
  assert.match(open[1].description, /entre 4 partes/)

  const closed = buildDeleteInviteOptions({ percentage: 25, acceptedParticipants: 2, pendingInvites: 1, sharingClosed: true })
  assert.deepEqual(closed.map((o) => o.mode), ['recuperar'])

  const alone = buildDeleteInviteOptions({ percentage: 50, acceptedParticipants: 0, pendingInvites: 1, sharingClosed: false })
  assert.deepEqual(alone.map((o) => o.mode), ['recuperar'])
})

test('historial de firmas manuscritas: se usa la más reciente', () => {
  const sigs = [
    { id: 'c1', signer_role: 'custodian', signer_user_id: 'o', participation_id: null, signed_at: '2026-12-01' },
    { id: 'a', signer_role: 'participant', signer_user_id: 'u', participation_id: 'p1', signed_at: '2026-12-01' },
    { id: 'b', signer_role: 'participant', signer_user_id: 'u', participation_id: 'p1', signed_at: '2026-12-05' },
  ]
  assert.equal(pickLatestHandwrittenSignature(sigs, { participationId: 'p1', role: 'participant' })?.id, 'b')
  assert.equal(pickLatestHandwrittenSignature(sigs, { role: 'custodian' })?.id, 'c1')
  assert.deepEqual(keepLatestHandwrittenPerSigner(sigs).map((s) => s.id), ['c1', 'b'])
})

test('lista «Firmas»: firmada con la firma manuscrita más reciente (sin «Volver a firmar» desde v1.36.0)', () => {
  const rows = buildSignatureRows({
    ownerShare: { id: 'o', role: 'PROPIETARIO', percentage: 50, status: 'ACEPTADA' },
    participantShares: [{ id: 'p1', role: 'PARTICIPANTE', percentage: 50, status: 'ACEPTADA' }],
    pendingInvites: [],
    certification: null,
    handwrittenSignatures: [
      { id: 'a', signer_role: 'participant', participation_id: 'p1', full_name: 'Ana', nif: '1', signature_image_b64: 'old', signed_at: '2026-12-01' },
      { id: 'b', signer_role: 'participant', participation_id: 'p1', full_name: 'Ana', nif: '1', signature_image_b64: 'new', signed_at: '2026-12-05' },
    ],
    digitalByShareId: new Map(),
  })
  const p = rows.find((r) => r.key === 'p1')!
  assert.equal(p.badgeLabel, 'Firmada')
  assert.equal(p.hasHandwritten, true)
  assert.equal(p.handwrittenImage, 'new')
})

test('interfaz: sin porcentaje manual y botón Eliminar con recuperar/repartir', () => {
  const sheet = read('../../components/tickets/CreateParticipationSheet.tsx')
  assert.ok(!sheet.includes('Porcentaje manual'))
  assert.ok(!sheet.includes('create_manual_participation'))

  const card = read('../../components/tickets/OwnershipBreakdownCard.tsx')
  assert.ok(card.includes("supabase.rpc('cancel_pending_invite'"))
  assert.ok(card.includes('p_mode: mode'))
  assert.ok(card.includes('DeleteInviteChoiceModal'))
  assert.ok(card.includes('regeneratedInviteNote(invite.regenerated_from)'))
  assert.ok(card.includes('sharingClosed,'))

  const list = read('../../components/tickets/TicketListItemCard.tsx')
  assert.ok(list.includes("shareButton.kind === 'not_shared'"))

})

test('migraciones v1.35.0: reglas en el servidor y bloque de reversión', () => {
  const m1 = read('../../../supabase/migrations/20261206090000_sharing_rules_equal_split_regenerate.sql')
  const m2 = read('../../../supabase/migrations/20261206100000_waiver_regenerate_resign.sql')
  for (const m of [m1, m2]) assert.ok(m.includes('-- ROLLBACK:'))
  assert.ok(m1.includes('revoke execute on function public.create_manual_participation(uuid, numeric, text) from authenticated'))
  assert.ok(m1.includes("Este décimo ya se ha comprobado: ya no se puede compartir"))
  assert.ok(m1.includes("p_mode text default 'recuperar'"))
  assert.ok(m2.includes("public.create_regenerated_invite(\n        v_ticket.id, v_ticket.owner_id, v_share.percentage, null, 'RENUNCIADA'"))
  assert.ok(m2.includes('ticket_handwritten_signatures_custodian_unique'))
  assert.ok(m2.includes("'Ya has firmado esta participación'"))
})
