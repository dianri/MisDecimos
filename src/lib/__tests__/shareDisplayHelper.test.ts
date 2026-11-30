import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  getShareBadgeState,
  getShareDisplayName,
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
})
