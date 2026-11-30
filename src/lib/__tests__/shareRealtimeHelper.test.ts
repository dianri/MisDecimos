import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  findNewlyAcceptedShares,
  formatShareClaimedToast,
  shouldAutoCloseShareModal,
  type ShareRealtimeCandidate,
} from '../shareRealtimeHelper.ts'

describe('shareRealtimeHelper', () => {
  it('findNewlyAcceptedShares detects transitions from PENDIENTE to ACEPTADA and newly inserted PARTICIPANTE shares', () => {
    const prev: ShareRealtimeCandidate[] = [
      { id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 80 },
      {
        id: 'share-1',
        role: 'PARTICIPANTE',
        status: 'PENDIENTE',
        percentage: 20,
        profiles: { display_name: 'Carlos', email: 'carlos@example.com' },
      },
    ]

    const next: ShareRealtimeCandidate[] = [
      { id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 60 },
      {
        id: 'share-1',
        role: 'PARTICIPANTE',
        status: 'ACEPTADA',
        percentage: 20,
        profiles: { display_name: 'Carlos', email: 'carlos@example.com' },
      },
      {
        id: 'share-2',
        role: 'PARTICIPANTE',
        status: 'ACEPTADA',
        percentage: 20,
        profiles: { display_name: null, email: 'lucia@example.com' },
      },
    ]

    const result = findNewlyAcceptedShares(prev, next)
    assert.equal(result.length, 2)
    assert.deepEqual(result[0], {
      id: 'share-1',
      participantName: 'Carlos',
      percentage: 20,
    })
    assert.deepEqual(result[1], {
      id: 'share-2',
      participantName: 'lucia@example.com',
      percentage: 20,
    })
    assert.equal(
      formatShareClaimedToast(result[0]),
      '¡Carlos ha reclamado su participación del 20 %!'
    )
  })

  it('findNewlyAcceptedShares ignores already accepted shares and non-participant inserts', () => {
    const prev: ShareRealtimeCandidate[] = [
      { id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 100 },
      { id: 'share-1', role: 'PARTICIPANTE', status: 'ACEPTADA', percentage: 10 },
    ]
    const next: ShareRealtimeCandidate[] = [
      { id: 'owner-1', role: 'PROPIETARIO', status: 'ACEPTADA', percentage: 90 },
      { id: 'share-1', role: 'PARTICIPANTE', status: 'ACEPTADA', percentage: 10 },
    ]

    assert.deepEqual(findNewlyAcceptedShares(prev, next), [])
  })

  it('shouldAutoCloseShareModal returns true only when activeShareId is ACEPTADA', () => {
    const invites: ShareRealtimeCandidate[] = [
      { id: 'inv-1', status: 'PENDIENTE', percentage: 25 },
      { id: 'inv-2', status: 'ACEPTADA', percentage: 25 },
    ]

    assert.equal(shouldAutoCloseShareModal(null, invites), false)
    assert.equal(shouldAutoCloseShareModal('inv-1', invites), false)
    assert.equal(shouldAutoCloseShareModal('inv-2', invites), true)
    assert.equal(shouldAutoCloseShareModal('inv-missing', invites), false)
  })
})
