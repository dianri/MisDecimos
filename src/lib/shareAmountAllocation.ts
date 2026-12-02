/**
 * Reparto de importes en céntimos que siempre cuadra con el total.
 *
 * Regla única (la misma que aplica el servidor en los avisos de premio):
 * - Cada partícipe o invitación recibe su parte redondeada A LA BAJA.
 * - El depositario (PROPIETARIO) absorbe el resto, igual que absorbe el
 *   redondeo de los porcentajes.
 *
 * Ejemplo: 20,00 € repartidos 33,34 % (depositario) + 33,33 % + 33,33 %
 *   -> 6,68 € + 6,66 € + 6,66 € = 20,00 € (antes se mostraba 6,67 × 3 = 20,01 €).
 */

/** Porcentaje en centésimas enteras (33.33 -> 3333) para evitar errores de coma flotante. */
function toBasisPoints(percentage: number): number {
  const value = Number(percentage)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * 100)
}

/** Parte de un partícipe o invitación: redondeo a la baja. */
export function participantShareCents(totalCents: number, percentage: number): number {
  const total = Math.max(0, Math.round(Number(totalCents) || 0))
  return Math.floor((total * toBasisPoints(percentage)) / 10_000)
}

/**
 * Parte del depositario: lo que le corresponde por porcentaje más el resto que
 * dejan los redondeos a la baja del resto de participaciones e invitaciones.
 */
export function ownerShareCents(
  totalCents: number,
  ownerPercentage: number,
  otherPercentages: number[]
): number {
  const total = Math.max(0, Math.round(Number(totalCents) || 0))
  const ownerBp = toBasisPoints(ownerPercentage)
  const othersBp = otherPercentages.map(toBasisPoints)
  const allBp = Math.min(10_000, ownerBp + othersBp.reduce((a, b) => a + b, 0))
  const target = Math.round((total * allBp) / 10_000)
  const othersCents = othersBp.reduce((sum, bp) => sum + Math.floor((total * bp) / 10_000), 0)
  return Math.max(0, target - othersCents)
}

export interface ShareSlice {
  id: string
  percentage: number
  isOwner: boolean
}

/**
 * Reparte `totalCents` entre todas las porciones (participaciones aceptadas e
 * invitaciones pendientes). Devuelve un mapa id -> céntimos.
 */
export function allocateShareCents(totalCents: number, slices: ShareSlice[]): Map<string, number> {
  const result = new Map<string, number>()
  const others = slices.filter((s) => !s.isOwner)
  for (const slice of others) {
    result.set(slice.id, participantShareCents(totalCents, slice.percentage))
  }
  const owners = slices.filter((s) => s.isOwner)
  if (owners.length > 0) {
    const [owner, ...extraOwners] = owners
    // Caso anómalo de varias filas de depositario: solo la primera absorbe el resto
    for (const extra of extraOwners) {
      result.set(extra.id, participantShareCents(totalCents, extra.percentage))
    }
    result.set(
      owner.id,
      ownerShareCents(
        totalCents,
        owner.percentage,
        [...others, ...extraOwners].map((s) => s.percentage)
      )
    )
  }
  return result
}

/**
 * Importe del usuario en un décimo. Para el depositario necesita los porcentajes
 * del resto de participaciones e invitaciones; si no se conocen, usa el redondeo
 * normal como aproximación.
 */
export function userShareCents(params: {
  totalCents: number
  percentage: number
  isOwner: boolean
  otherPercentages?: number[]
}): number {
  if (!params.isOwner) return participantShareCents(params.totalCents, params.percentage)
  if (params.otherPercentages) {
    return ownerShareCents(params.totalCents, params.percentage, params.otherPercentages)
  }
  return Math.round((Math.max(0, params.totalCents) * toBasisPoints(params.percentage)) / 10_000)
}
