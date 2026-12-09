/**
 * Previsualización del reparto «Partes iguales» de la hoja Nueva Participación.
 * El cálculo real lo hace la RPC `create_equal_split_participations`; esto solo
 * reproduce los importes y los textos que ve el propietario antes de confirmar.
 */
export interface EqualSplitPreview {
  /** Porcentaje real que conserva el propietario, con el resto oculto (v1.38.0). */
  ownerPart: number
  /** Porcentaje de cada participación creada para otras personas. */
  basePart: number
  /** Número de participaciones que se crearán para otras personas. */
  participationCount: number
  /** Línea del desglose para el propietario: «Tú: X%». */
  ownerLine: string
  /** Una línea por participación, sin coletilla: «Participación 1: X%». */
  participationLines: string[]
  /** Aviso cuando el propietario no se incluye en el reparto (null si se incluye). */
  excludedNotice: string | null
  /** v1.39.2: porcentaje que se muestra al propietario (igual que los demás, o 0 si no participa). */
  visibleOwnerPart: number
  /** v1.39.2: importe de cada parte en céntimos, redondeado a la baja (null sin importe total). */
  partCents: number | null
}

const round2 = (n: number) => Math.round(n * 100) / 100
/** Trunca a centésimas como `trunc(x, 2)` en PostgreSQL. */
const trunc2 = (n: number) => Math.floor(n * 100 + 1e-9) / 100

export function computeEqualSplitPreview(input: {
  availablePercentage: number
  partsCount: number
  ownerIncluded: boolean
  /** Importe total del registro en céntimos (20 € × décimos). */
  totalCents?: number
}): EqualSplitPreview {
  const available = Number(input.availablePercentage) || 0
  const parts = Math.max(1, Math.floor(Number(input.partsCount) || 1))
  // v1.38.0: todas las partes iguales (truncadas); el resto se lo queda el propietario sin mostrarlo
  const basePart = trunc2(available / parts)
  const participationCount = input.ownerIncluded ? parts - 1 : parts
  const ownerPart = round2(available - basePart * participationCount)
  const visibleOwnerPart = input.ownerIncluded ? basePart : 0

  const totalCents = Number(input.totalCents)
  const partCents =
    Number.isFinite(totalCents) && totalCents > 0
      ? Math.floor((Math.round(totalCents) * Math.round(basePart * 100)) / 10_000)
      : null

  return {
    ownerPart,
    basePart,
    visibleOwnerPart,
    partCents,
    participationCount,
    ownerLine: `Tú: ${visibleOwnerPart}%`,
    participationLines: Array.from(
      { length: Math.max(0, participationCount) },
      (_, i) => (participationCount === 1 ? `Participación: ${basePart}%` : `Participación ${i + 1}: ${basePart}%`)
    ),
    excludedNotice: input.ownerIncluded
      ? null
      : `Se crearán ${participationCount} participaciones para otras personas y tú no recibirás parte del premio.`,
  }
}
