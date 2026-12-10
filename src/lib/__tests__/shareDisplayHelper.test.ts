import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getShareBadgeState,
  getShareDisplayName,
  resolveEffectiveSharedAt,
  sortSharesDeterministically,
} from '../shareDisplayHelper.ts'

describe('shareDisplayHelper', () => {
  it('getShareDisplayName (v1.42.0): nombre real primero; la nota del propietario solo nombra invitaciones pendientes', () => {
    assert.equal(
      getShareDisplayName(
        {
          custom_label: '  Papá  ',
          label: 'Parte 2',
          profiles: { display_name: 'Carlos', email: 'carlos@example.com' },
        },
        0
      ),
      'Carlos'
    )
    // Invitación pendiente (sin perfil): la nota del propietario es su nombre provisional
    assert.equal(getShareDisplayName({ custom_label: '  Papá  ', label: 'Parte 2', profiles: null }, 0), 'Papá')

    assert.equal(
      getShareDisplayName(
        {
          custom_label: null,
          label: 'Parte 2',
          profiles: { display_name: 'Lucía', email: 'lucia@example.com' },
        },
        0
      ),
      'Lucía'
    )

    assert.equal(
      getShareDisplayName(
        {
          custom_label: null,
          label: 'Parte 2',
          profiles: { display_name: null, email: 'pepe@example.com' },
        },
        1
      ),
      'pepe@example.com'
    )

    assert.equal(
      getShareDisplayName({ custom_label: null, label: 'Parte 2', profiles: null }, 0),
      'Participación 1'
    )
    assert.equal(
      getShareDisplayName({ custom_label: '', label: null, profiles: null }, 1),
      'Participación 2'
    )
    assert.equal(
      getShareDisplayName({ custom_label: null, label: 'Participación de Pepe', profiles: null }, 2),
      'Participación de Pepe'
    )
  })

  it('getShareBadgeState returns ENVIADA when PENDIENTE with shared_at, PENDIENTE otherwise, and ACEPTADA when claimed', () => {
    assert.equal(
      getShareBadgeState({ status: 'PENDIENTE', shared_at: '2026-11-30T21:00:00Z' }),
      'ENVIADA'
    )
    assert.equal(
      getShareBadgeState({ status: 'PENDIENTE', shared_at: null }),
      'PENDIENTE'
    )
    assert.equal(
      getShareBadgeState({ status: 'ACEPTADA', shared_at: '2026-11-30T21:00:00Z' }),
      'ACEPTADA'
    )
    assert.equal(
      getShareBadgeState({ status: 'RENUNCIADA', shared_at: null }),
      'RENUNCIADA'
    )
  })

  it('sortSharesDeterministically preserves creation order even after editing custom_label or shared_at', () => {
    const items = [
      { id: 'b', created_at: '2026-11-30T10:02:00Z', custom_label: 'Papá', shared_at: '2026-11-30T12:00:00Z' },
      { id: 'a', created_at: '2026-11-30T10:01:00Z', custom_label: null, shared_at: null },
      { id: 'c', created_at: '2026-11-30T10:03:00Z', custom_label: 'Mamá', shared_at: null },
    ]
    const sorted = sortSharesDeterministically(items)
    assert.deepEqual(
      sorted.map((x) => x.id),
      ['a', 'b', 'c']
    )
  })

  it('resolveEffectiveSharedAt detects ENVIADA from either ownership_shares or pending_invites', () => {
    const fromShare = resolveEffectiveSharedAt('2026-11-30T11:00:00Z', null)
    assert.equal(getShareBadgeState({ status: 'PENDIENTE', shared_at: fromShare }), 'ENVIADA')

    const fromInvite = resolveEffectiveSharedAt(null, '2026-11-30T11:05:00Z')
    assert.equal(getShareBadgeState({ status: 'PENDIENTE', shared_at: fromInvite }), 'ENVIADA')

    const none = resolveEffectiveSharedAt(null, null)
    assert.equal(getShareBadgeState({ status: 'PENDIENTE', shared_at: none }), 'PENDIENTE')
  })
})

describe('applyOwnerNotes (v1.42.0)', () => {
  it('pone las notas privadas en memoria y hereda la de la invitación aceptada', async () => {
    const { applyOwnerNotes, buildOwnerNotesMap } = await import('../shareDisplayHelper.ts')
    const notes = buildOwnerNotesMap([
      { target_type: 'invite', target_id: 'inv-1', note: 'El del bar' },
      { target_type: 'invite', target_id: 'inv-2', note: 'Primo' },
      { target_type: 'share', target_id: 'sh-3', note: '  ' },
      { target_type: 'otro', target_id: 'x', note: 'ignorar' },
    ])
    assert.deepEqual(notes, { 'invite:inv-1': 'El del bar', 'invite:inv-2': 'Primo' })

    const { shares, invites } = applyOwnerNotes(
      [
        { id: 'sh-1', user_id: 'u1', custom_label: 'columna antigua' },
        { id: 'sh-2', user_id: 'u2', custom_label: null },
      ],
      [
        { id: 'inv-1', status: 'ACEPTADA', accepted_by_user_id: 'u1', accepted_at: '2026-12-01', custom_label: null },
        { id: 'inv-2', status: 'PENDIENTE', accepted_by_user_id: null, custom_label: 'columna antigua' },
      ],
      notes
    )
    assert.equal(shares[0].custom_label, 'El del bar')
    assert.deepEqual(shares[0].owner_note_source, { type: 'invite', id: 'inv-1' })
    assert.equal(shares[1].custom_label, null)
    assert.equal(shares[1].owner_note_source, null)
    assert.equal(invites[1].custom_label, 'Primo')

    // La nota propia de la participación manda sobre la heredada
    const own = applyOwnerNotes([{ id: 'sh-1', user_id: 'u1', custom_label: null as string | null }], [], { 'share:sh-1': 'Vecino' })
    assert.deepEqual(own.shares[0].owner_note_source, { type: 'share', id: 'sh-1' })
    assert.equal(own.shares[0].custom_label, 'Vecino')
  })

  it('el reparto guarda la nota en share_owner_notes y el Acuerdo no la recibe', async () => {
    const { readFileSync } = await import('node:fs')
    const card = readFileSync(new URL('../../components/tickets/OwnershipBreakdownCard.tsx', import.meta.url), 'utf8')
    assert.match(card, /from\('share_owner_notes'\)/)
    assert.doesNotMatch(card, /update\(\{ custom_label/)
    assert.match(card, /Nota: \$\{share\.custom_label\.trim\(\)\}/)
    const page = readFileSync(new URL('../../pages/TicketDetailPage.tsx', import.meta.url), 'utf8')
    assert.match(page, /shares=\{notedBreakdown\.shares\}/)
    assert.doesNotMatch(page, /LegalCertificationTab[^>]*notedBreakdown/)
  })
})
