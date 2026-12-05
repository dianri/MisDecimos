/**
 * Previsualización del reparto «Partes iguales» de la hoja Nueva Participación.
 * El cálculo real lo hace la RPC `create_equal_split_participations`; esto solo
 * reproduce los importes y los textos que ve el propietario antes de confirmar.
 */
export interface EqualSplitPreview {
  /** Porcentaje que conserva el propietario (0 si no se incluye). */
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
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function computeEqualSplitPreview(input: {
  availablePercentage: number
  partsCount: number
  ownerIncluded: boolean
}): EqualSplitPreview {
  const available = Number(input.availablePercentage) || 0
  const parts = Math.max(1, Math.floor(Number(input.partsCount) || 1))
  const basePart = round2(available / parts)
  const participationCount = input.ownerIncluded ? parts - 1 : parts
  // El propietario absorbe el redondeo cuando participa
  const ownerPart = input.ownerIncluded ? round2(available - basePart * (parts - 1)) : 0

  return {
    ownerPart,
    basePart,
    participationCount,
    ownerLine: `Tú: ${ownerPart}%`,
    participationLines: Array.from(
      { length: Math.max(0, participationCount) },
      (_, i) => (participationCount === 1 ? `Participación: ${basePart}%` : `Participación ${i + 1}: ${basePart}%`)
    ),
    excludedNotice: input.ownerIncluded
      ? null
      : `Se crearán ${participationCount} participaciones para otras personas y tú no recibirás parte del premio.`,
  }
}
