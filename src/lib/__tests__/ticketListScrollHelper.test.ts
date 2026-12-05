import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  clearTicketsReturnState,
  readTicketsReturnState,
  saveTicketsReturnState,
  TICKETS_RETURN_STATE_KEY,
  TICKETS_RETURN_STATE_TTL_MS,
  type StorageLike,
} from '../ticketListScrollHelper.ts'

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v)
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

describe('ticketListScrollHelper', () => {
  it('saves, reads and clears return state with ticketId, scrollY and filter', () => {
    const storage = createMemoryStorage()
    const now = 1_700_000_000_000

    saveTicketsReturnState(
      { ticketId: 'ticket-42', scrollY: 642.7, filter: 'premiados' },
      storage,
      now
    )

    const loaded = readTicketsReturnState(storage, now + 5_000)
    assert.deepEqual(loaded, {
      ticketId: 'ticket-42',
      scrollY: 643,
      filter: 'premiados',
      savedAt: now,
    })

    clearTicketsReturnState(storage)
    assert.equal(readTicketsReturnState(storage, now + 5_000), null)
  })

  it('expires stale return state beyond TTL and cleans storage', () => {
    const storage = createMemoryStorage()
    const now = 1_700_000_000_000

    saveTicketsReturnState(
      { ticketId: 'ticket-99', scrollY: 300, filter: 'participaciones' },
      storage,
      now
    )

    const expired = readTicketsReturnState(
      storage,
      now + TICKETS_RETURN_STATE_TTL_MS + 1
    )
    assert.equal(expired, null)
    assert.equal(storage.getItem(TICKETS_RETURN_STATE_KEY), null)
  })

  it('handles malformed JSON or invalid filter safely', () => {
    const storage = createMemoryStorage()
    storage.setItem(TICKETS_RETURN_STATE_KEY, '{bad json')
    assert.equal(readTicketsReturnState(storage), null)

    storage.setItem(
      TICKETS_RETURN_STATE_KEY,
      JSON.stringify({ ticketId: 't-1', scrollY: -50, filter: 'unknown', savedAt: 100 })
    )
    const parsed = readTicketsReturnState(storage, 200)
    assert.deepEqual(parsed, {
      ticketId: 't-1',
      scrollY: 0,
      filter: 'decimos',
      savedAt: 100,
    })
  })
})
