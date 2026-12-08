/**
 * ownershipSegments.ts — Generación determinista de segmentos radiales para el gráfico Donut
 * Sustituye los círculos SVG superpuestos por 50 segmentos radiales discretos sin solapamiento.
 */

export interface RadialSegment {
  index: number
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  category: 'propietario' | 'cotitulares' | 'pendientes' | 'disponible'
  pct: number
}

export const SEGMENT_COLORS = {
  propietario: '#4E6E5D',
  cotitulares: '#C5A880',
  pendientes: 'rgba(197, 168, 128, 0.45)',
  disponible: '#E5E7EB',
} as const

/**
 * v1.37.0: colores distintos para cada partícipe dentro de la paleta de la app
 * (dorados, terracotas, azules y verdes apagados), sin repetir el verde del propietario.
 * Si hay más partícipes que colores, se repite la secuencia.
 */
export const PARTICIPANT_COLORS = [
  '#C5A880', // dorado
  '#5B7FA6', // azul pizarra
  '#B5714F', // terracota
  '#8A6FA8', // malva
  '#6E9C8E', // verde agua
  '#D1A23F', // ocre
  '#A65A6A', // granate suave
  '#7C8A99', // gris azulado
] as const

export function participantColor(index: number): string {
  const i = Math.abs(Math.trunc(Number(index) || 0)) % PARTICIPANT_COLORS.length
  return PARTICIPANT_COLORS[i]
}

export const TOTAL_RADIAL_SEGMENTS = 50
export const INNER_RADIUS = 34
export const OUTER_RADIUS = 42.5

export const DONUT_RADIUS = 62
export const DONUT_STROKE_WIDTH = 15
export const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS

export interface DonutSolidArc {
  /** Clave única para React (la categoría o `cotitular-<id>`). */
  key: string
  category: 'propietario' | 'cotitulares' | 'pendientes'
  color: string
  percent: number
  length: number
  offset: number
}

/**
 * Calcula los arcos SVG sólidos y continuos para el anillo Donut.
 * Centro (80, 80), radio r=62, grosor strokeWidth=15, rotados -90° para empezar a las 12 en punto.
 * Cada categoría > 0 genera un tramo continuo con desplazamiento acumulado para evitar cualquier solapamiento.
 */
export function computeSolidDonutArcs(
  ownerPercent: number,
  coOwnersPercent: number,
  pendingPercent: number,
  radius: number = DONUT_RADIUS,
  participantSlices?: Array<{ id: string; percent: number }>
): {
  circumference: number
  arcs: DonutSolidArc[]
  totalAllocated: number
  availablePercent: number
} {
  const circumference = 2 * Math.PI * radius

  const oPct = Math.max(0, Math.min(100, Number(ownerPercent) || 0))
  const cPct = Math.max(0, Math.min(100 - oPct, Number(coOwnersPercent) || 0))
  const pPct = Math.max(0, Math.min(100 - (oPct + cPct), Number(pendingPercent) || 0))

  const arcs: DonutSolidArc[] = []
  let accumulatedLength = 0

  if (oPct > 0) {
    const length = (oPct / 100) * circumference
    arcs.push({
      key: 'propietario',
      category: 'propietario',
      color: SEGMENT_COLORS.propietario,
      percent: oPct,
      length,
      offset: 0,
    })
    accumulatedLength += length
  }

  if (cPct > 0) {
    const slices = (participantSlices || [])
      .map((slice, index) => ({ ...slice, index, percent: Math.max(0, Number(slice.percent) || 0) }))
      .filter((slice) => slice.percent > 0)
    const slicesTotal = slices.reduce((acc, slice) => acc + slice.percent, 0)
    if (slices.length > 0 && Math.abs(slicesTotal - cPct) < 0.01) {
      // Un tramo por partícipe, cada uno con su color
      for (const slice of slices) {
        const length = (slice.percent / 100) * circumference
        arcs.push({
          key: `cotitular-${slice.id}`,
          category: 'cotitulares',
          color: participantColor(slice.index),
          percent: slice.percent,
          length,
          offset: -accumulatedLength,
        })
        accumulatedLength += length
      }
    } else {
      const length = (cPct / 100) * circumference
      arcs.push({
        key: 'cotitulares',
        category: 'cotitulares',
        color: SEGMENT_COLORS.cotitulares,
        percent: cPct,
        length,
        offset: -accumulatedLength,
      })
      accumulatedLength += length
    }
  }

  if (pPct > 0) {
    const length = (pPct / 100) * circumference
    arcs.push({
      key: 'pendientes',
      category: 'pendientes',
      color: SEGMENT_COLORS.pendientes,
      percent: pPct,
      length,
      offset: -accumulatedLength,
    })
    accumulatedLength += length
  }

  const totalAllocated = oPct + cPct + pPct
  const availablePercent = Math.max(0, 100 - totalAllocated)

  return {
    circumference,
    arcs,
    totalAllocated,
    availablePercent,
  }
}

/**
 * Calcula 50 segmentos radiales discretos distribuidos uniformemente cada 7.2°
 * empezando a las 12 en punto (-90°).
 *
 * Cada segmento i (0..49) se clasifica de forma determinista y exclusiva:
 * - Propietario: Verde corporativo (#2E6146)
 * - Cotitulares: Azul (#2563EB)
 * - Pendientes: Naranja / Ámbar (#D97706)
 * - Disponible / Resto: Gris suave (#E5E7EB)
 *
 * Se garantiza continuidad en cada tramo sin solapamiento y al menos 1 segmento
 * visible para cualquier cuota > 0.
 */
export function computeRadialOwnershipSegments(
  ownerPercent: number,
  coOwnersPercent: number,
  pendingPercent: number
): RadialSegment[] {
  const oPct = Math.max(0, Math.min(100, Number(ownerPercent) || 0))
  const cPct = Math.max(0, Math.min(100 - oPct, Number(coOwnersPercent) || 0))
  const pPct = Math.max(0, Math.min(100 - (oPct + cPct), Number(pendingPercent) || 0))

  // Conteo acumulado proporcional de segmentos sobre un total de 50
  let c1 = Math.round((oPct / 100) * TOTAL_RADIAL_SEGMENTS)
  let c2 = Math.round(((oPct + cPct) / 100) * TOTAL_RADIAL_SEGMENTS)
  let c3 = Math.round(((oPct + cPct + pPct) / 100) * TOTAL_RADIAL_SEGMENTS)

  // Garantizar al menos 1 segmento para cualquier tramo > 0
  if (oPct > 0 && c1 === 0) c1 = 1
  if (cPct > 0 && c2 <= c1) c2 = c1 + 1
  if (pPct > 0 && c3 <= c2) c3 = c2 + 1

  // Asegurar que el total no exceda 50 segmentos, ajustando proporcionalmente
  if (c3 > TOTAL_RADIAL_SEGMENTS) {
    const overflow = c3 - TOTAL_RADIAL_SEGMENTS
    c3 = TOTAL_RADIAL_SEGMENTS
    c2 = Math.max(cPct > 0 ? 1 : 0, c2 - overflow)
    if (c2 <= c1 && cPct > 0 && oPct > 0) {
      c1 = Math.max(1, c1 - 1)
    }
  }

  return Array.from({ length: TOTAL_RADIAL_SEGMENTS }, (_, i) => {
    // Punto medio porcentual del segmento i (0..49): exacta progresión 1%, 3%, 5% ... 99%
    const pct = ((i + 0.5) / TOTAL_RADIAL_SEGMENTS) * 100

    let color: string = SEGMENT_COLORS.disponible
    let category: RadialSegment['category'] = 'disponible'

    if (i < c1) {
      color = SEGMENT_COLORS.propietario
      category = 'propietario'
    } else if (i < c2) {
      color = SEGMENT_COLORS.cotitulares
      category = 'cotitulares'
    } else if (i < c3) {
      color = SEGMENT_COLORS.pendientes
      category = 'pendientes'
    }

    // Distribución uniforme cada 360 / 50 = 7.2 grados, empezando a las 12 en punto (-90°)
    const angleDeg = (i * 360) / TOTAL_RADIAL_SEGMENTS - 90
    const rad = (angleDeg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)

    return {
      index: i,
      x1: Number((50 + INNER_RADIUS * cos).toFixed(3)),
      y1: Number((50 + INNER_RADIUS * sin).toFixed(3)),
      x2: Number((50 + OUTER_RADIUS * cos).toFixed(3)),
      y2: Number((50 + OUTER_RADIUS * sin).toFixed(3)),
      color,
      category,
      pct: Number(pct.toFixed(2)),
    }
  })
}
