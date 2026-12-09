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

import { visibleOwnerPercent } from './sharingRules.ts'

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
    // v1.39.2: en un reparto igual el propietario ve lo mismo que los demás (redondeo a la baja)
    const visible = visibleOwnerPercent(params.percentage, params.otherPercentages)
    if (visible !== params.percentage) return participantShareCents(params.totalCents, visible)
    return ownerShareCents(params.totalCents, params.percentage, params.otherPercentages)
  }
  return Math.round((Math.max(0, params.totalCents) * toBasisPoints(params.percentage)) / 10_000)
}

/* ------------------------------------------------------------------------- */
/* Importes visibles iguales (v1.39.2)                                        */
/* ------------------------------------------------------------------------- */

export interface DisplayShareItem {
  /** Porcentaje que se muestra (el del propietario sin las centésimas sobrantes). */
  percentage: number
  /** Importe que se muestra, siempre redondeado a la baja. */
  cents: number
}

export interface DisplayShares {
  byId: Map<string, DisplayShareItem>
  /** Céntimos que no se muestran por el redondeo a la baja (a cargo del propietario). */
  remainderCents: number
  /** Centésimas de porcentaje que no se muestran (a cargo del propietario). */
  remainderPercent: number
}

/**
 * v1.39.2: lo que ven los usuarios. En un reparto a partes iguales todos ven el mismo
 * porcentaje y el mismo importe (p. ej. 33,33 % y 6,66 € de 20 €), redondeado a la baja.
 * El propietario se queda internamente el resto (0,01 % y 0,02 €), que solo se indica en el PDF.
 */
export function computeDisplayShares(totalCents: number, slices: ShareSlice[]): DisplayShares {
  const total = Math.max(0, Math.round(Number(totalCents) || 0))
  const others = slices.filter((s) => !s.isOwner).map((s) => Number(s.percentage) || 0)
  const byId = new Map<string, DisplayShareItem>()
  let shownBp = 0
  let realBp = 0
  let shownCents = 0
  for (const slice of slices) {
    const real = Number(slice.percentage) || 0
    const pct = slice.isOwner ? visibleOwnerPercent(real, others) : real
    const cents = participantShareCents(total, pct)
    byId.set(slice.id, { percentage: pct, cents })
    shownBp += toBasisPoints(pct)
    realBp += toBasisPoints(real)
    shownCents += cents
  }
  const realCents = Math.round((total * Math.min(10_000, realBp)) / 10_000)
  return {
    byId,
    remainderCents: Math.max(0, realCents - shownCents),
    remainderPercent: Math.max(0, realBp - shownBp) / 100,
  }
}

/** Texto de la nota del PDF; null si no hay resto. */
export function formatRemainderNote(display: Pick<DisplayShares, 'remainderCents' | 'remainderPercent'>): string | null {
  if (display.remainderCents <= 0 && display.remainderPercent <= 0) return null
  const pct = display.remainderPercent.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  const eur = (display.remainderCents / 100).toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `Resto por redondeo (${pct} % · ${eur} €) a cargo del propietario: todas las participaciones se muestran con el mismo importe redondeado a la baja.`
}
