import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getShareBadgeState,
  getShareDisplayName,
  resolveEffectiveSharedAt,
  sortSharesDeterministically,
} from '../shareDisplayHelper.ts'

describe('shareDisplayHelper', () => {
  it('getShareDisplayName prioritizes custom_label, then profile name/email, then Participación N', () => {
    assert.equal(
      getShareDisplayName(
        {
          custom_label: '  Papá  ',
          label: 'Parte 2',
          profiles: { display_name: 'Carlos', email: 'carlos@example.com' },
        },
        0
      ),
      'Papá'
    )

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
