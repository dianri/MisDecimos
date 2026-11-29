export const FIXED_TICKET_PRICE_EUROS = 20
export const FIXED_TICKET_PRICE_LABEL = '20,00 €'

/**
 * Normaliza un campo numérico de décimo rellenando con ceros a la izquierda
 * hasta `targetLength` únicamente si el usuario ha introducido al menos 1 dígito.
 */
export function normalizeTicketField(raw: string, targetLength: number): string {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  return digits.slice(0, targetLength).padStart(targetLength, '0')
}

/**
 * Normaliza número (5 cifras), serie (3 cifras) y fracción (2 cifras)
 * manteniendo vacíos los campos opcionales no rellenados.
 */
export function normalizeTicketNumbers(input: {
  number: string
  serie: string
  fraccion: string
}): { number: string; serie: string; fraccion: string } {
  return {
    number: normalizeTicketField(input.number, 5),
    serie: normalizeTicketField(input.serie, 3),
    fraccion: normalizeTicketField(input.fraccion, 2),
  }
}
