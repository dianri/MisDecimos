import type { HomeTicketFilter } from './ticketCardHelper.ts'

export const TICKETS_RETURN_STATE_KEY = 'misdecimos_tickets_return_state'
export const TICKETS_RETURN_STATE_TTL_MS = 30 * 60 * 1000

export interface StorageLike {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

export interface TicketsReturnState {
  ticketId: string
  scrollY: number
  filter: HomeTicketFilter
  savedAt: number
}

function resolveStorage(customStorage?: StorageLike | null): StorageLike | null {
  if (customStorage !== undefined) return customStorage
  if (typeof window !== 'undefined' && window.sessionStorage) {
    return window.sessionStorage
  }
  return null
}

function isValidHomeFilter(value: unknown): value is HomeTicketFilter {
  return value === 'decimos' || value === 'participaciones' || value === 'premiados'
}

export function saveTicketsReturnState(
  input: { ticketId: string; scrollY: number; filter: HomeTicketFilter },
  customStorage?: StorageLike | null,
  nowMs = Date.now()
): void {
  const storage = resolveStorage(customStorage)
  if (!storage || !input.ticketId) return

  const payload: TicketsReturnState = {
    ticketId: input.ticketId,
    scrollY: Number.isFinite(input.scrollY) ? Math.max(0, Math.round(input.scrollY)) : 0,
    filter: isValidHomeFilter(input.filter) ? input.filter : 'decimos',
    savedAt: nowMs,
  }

  try {
    storage.setItem(TICKETS_RETURN_STATE_KEY, JSON.stringify(payload))
  } catch {
    // Ignorar errores de cuota/modo privado
  }
}

export function readTicketsReturnState(
  customStorage?: StorageLike | null,
  nowMs = Date.now()
): TicketsReturnState | null {
  const storage = resolveStorage(customStorage)
  if (!storage) return null

  try {
    const raw = storage.getItem(TICKETS_RETURN_STATE_KEY)
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<TicketsReturnState> | null
    if (!parsed || typeof parsed.ticketId !== 'string' || !parsed.ticketId) {
      return null
    }

    const savedAt = typeof parsed.savedAt === 'number' ? parsed.savedAt : 0
    if (savedAt <= 0 || nowMs - savedAt > TICKETS_RETURN_STATE_TTL_MS) {
      storage.removeItem(TICKETS_RETURN_STATE_KEY)
      return null
    }

    return {
      ticketId: parsed.ticketId,
      scrollY: typeof parsed.scrollY === 'number' && Number.isFinite(parsed.scrollY)
        ? Math.max(0, parsed.scrollY)
        : 0,
      filter: isValidHomeFilter(parsed.filter) ? parsed.filter : 'decimos',
      savedAt,
    }
  } catch {
    return null
  }
}

export function clearTicketsReturnState(customStorage?: StorageLike | null): void {
  const storage = resolveStorage(customStorage)
  if (!storage) return
  try {
    storage.removeItem(TICKETS_RETURN_STATE_KEY)
  } catch {
    // Ignorar
  }
}
