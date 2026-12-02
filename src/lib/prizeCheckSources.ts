/**
 * Fuentes de la comprobación de premios: etiquetas legibles y enlaces de comprobación
 * externa. Los enlaces solo se ofrecen cuando el servidor responde SOURCES_UNAVAILABLE
 * (han fallado la API de El País y la fuente de respaldo).
 */

export const SOURCES_UNAVAILABLE_CODE = 'SOURCES_UNAVAILABLE'

const SOURCE_LABELS: Record<string, string> = {
  elpais: 'El País',
  historico_oficial: 'Archivo Oficial Histórico',
  rtve_pclemente: 'RTVE (fuente de respaldo, provisional)',
  simulacion: 'Simulación',
}

export function formatPrizeCheckSource(source: unknown, fallback = 'oficial'): string {
  const raw = String(source ?? '').trim()
  if (!raw) return fallback
  return SOURCE_LABELS[raw.toLowerCase()] ?? raw
}

export interface ExternalPrizeCheckLink {
  label: string
  url: string
}

function isElNino(drawType: string | null | undefined, drawDate: string | null | undefined): boolean {
  return drawType === 'EL_NINO' || String(drawDate ?? '').includes('-01-06')
}

/**
 * Enlaces para comprobar el décimo fuera de la app.
 * - RTVE: páginas de resultados (las mismas que usa la fuente de respaldo).
 * - El Mundo: comprobador con el número rellenado (solo Navidad, formato verificado).
 */
export function buildExternalPrizeCheckLinks(params: {
  number: string | null | undefined
  drawType?: string | null
  drawDate?: string | null
}): ExternalPrizeCheckLink[] {
  const nino = isElNino(params.drawType, params.drawDate)
  const links: ExternalPrizeCheckLink[] = [
    {
      label: 'Comprobar en RTVE',
      url: nino
        ? 'https://www.rtve.es/loterias/loteria-nino/'
        : 'https://www.rtve.es/loterias/loteria-navidad/',
    },
  ]
  const digits = String(params.number ?? '').replace(/\D/g, '')
  if (!nino && digits.length >= 1 && digits.length <= 5) {
    links.push({
      label: 'Comprobar en El Mundo',
      url: `https://www.elmundo.es/loterias/loteria-navidad/comprobar-loteria.html?nlot=${digits.padStart(5, '0')}&importe=20`,
    })
  }
  return links
}
