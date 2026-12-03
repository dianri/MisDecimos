import { NAVIDAD_PEDREA, decodeNavidadPedrea } from "./navidadPedrea.ts"

/**
 * Base de datos oficial y motor de escrutinio para sorteos históricos.
 * Navidad (22 de diciembre) 2020–2025 y El Niño (6 de enero) 2020–2026.
 * Módulo puro: lo usan la Edge Function check-prizes y la app (src/lib/historicalDraws.ts).
 */

export interface HistoricalNavidadDraw {
  first: string
  second: string
  third: string
  fourths: string[]
  fifths: string[]
}

export interface HistoricalElNinoDraw {
  first: string
  second: string
  third: string
  fourDigits: string[]
  threeDigits: string[]
  twoDigits: string[]
  reintegros: string[]
}

export const NAVIDAD_DRAWS: Record<string, HistoricalNavidadDraw> = {
  '2025-12-22': {
    first: '79432',
    second: '70048',
    third: '90693',
    fourths: ['25508', '78477'],
    fifths: ['18669', '23112', '25412', '41716', '60649', '61366', '77715', '94273'],
  },
  '2024-12-22': {
    first: '72480',
    second: '40014',
    third: '11840',
    fourths: ['77768', '48020'],
    fifths: ['37876', '72853', '74778', '45456', '45225', '97345', '75143', '60622'],
  },
  '2023-12-22': {
    first: '88008',
    second: '58303',
    third: '31938',
    fourths: ['93361', '41147'],
    fifths: ['01568', '37038', '45353', '54274', '57421', '86007', '88979', '92023'],
  },
  '2022-12-22': {
    first: '05490',
    second: '04074',
    third: '45250',
    fourths: ['54289', '25296'],
    fifths: ['62391', '43696', '88509', '38454', '24492', '79138', '36142', '87092'],
  },
  '2021-12-22': {
    first: '86148',
    second: '72119',
    third: '19517',
    fourths: ['42833', '91179'],
    fifths: ['92052', '70316', '26711', '24198', '69457', '89053', '34345', '89109'],
  },
  '2020-12-22': {
    first: '72897',
    second: '06095',
    third: '52472',
    fourths: ['75981', '38341'],
    fifths: ['19371', '28674', '31617', '37023', '43831', '49760', '55483', '86986'],
  },
}

export const EL_NINO_DRAWS: Record<string, HistoricalElNinoDraw> = {
  '2026-01-06': {
    // Contrastado con el listado completo verificado con la lista oficial de SELAE
    // (NumerosLoteriaNavidad, El Niño 2026): las reglas de abajo lo reproducen sin diferencias.
    first: '06703',
    second: '45875',
    third: '32615',
    fourDigits: ['3682', '1829'],
    threeDigits: [
      '367', '643', '156', '325', '511', '058', '457', '510', '861', '640', '400', '887', '392', '248',
    ],
    twoDigits: ['27', '54', '37', '44', '94'],
    reintegros: ['3', '1', '0'],
  },
  '2025-01-06': {
    first: '78908',
    second: '06766',
    third: '66777',
    fourDigits: ['4276', '1454'],
    threeDigits: [
      '798', '824', '794', '981', '307', '548', '660', '366', '040', '756', '899', '184', '404', '306',
    ],
    twoDigits: ['31', '26', '89', '68', '11'],
    reintegros: ['8', '5', '0'],
  },
  '2024-01-06': {
    first: '94974',
    second: '89634',
    third: '57033',
    fourDigits: ['7247', '8172'],
    threeDigits: [
      '507', '296', '161', '978', '872', '506', '114', '488', '730', '428', '281', '568', '644', '598',
    ],
    twoDigits: ['66', '40', '32', '65', '99'],
    reintegros: ['4', '1', '9'],
  },
  '2023-01-06': {
    first: '89603',
    second: '72289',
    third: '18918',
    fourDigits: ['6338', '8173'],
    threeDigits: [
      '224', '231', '266', '278', '300', '387', '457', '527', '538', '550', '726', '760', '888', '928',
    ],
    twoDigits: ['11', '18', '24', '29', '41'],
    reintegros: ['3', '4', '9'],
  },
  '2022-01-06': {
    first: '41665',
    second: '44469',
    third: '19467',
    fourDigits: ['0512', '8387'],
    threeDigits: [
      '435', '842', '822', '851', '709', '740', '025', '300', '665', '632', '721', '239', '186', '641',
    ],
    twoDigits: ['50', '98', '80', '48', '41'],
    reintegros: ['5', '7', '2'],
  },
  '2021-01-06': {
    first: '19570',
    second: '03436',
    third: '05587',
    fourDigits: ['3350', '3156'],
    threeDigits: [
      '491', '418', '521', '936', '010', '918', '926', '835', '159', '741', '173', '935', '432', '672',
    ],
    twoDigits: ['69', '28', '41', '24', '07'],
    reintegros: ['0', '4', '7'],
  },
  '2020-01-06': {
    // La terminación 967 salió dos veces en las extracciones de 3 cifras: cobra dos veces
    // (200 € por décimo), como confirmó Loterías y Apuestas del Estado.
    first: '57342',
    second: '21816',
    third: '26706',
    fourDigits: ['1867', '5343'],
    threeDigits: [
      '967', '980', '158', '702', '851', '660', '618', '002', '967', '141', '934', '992', '918', '888',
    ],
    twoDigits: ['03', '40', '71', '69', '25'],
    reintegros: ['2', '0', '7'],
  },
}

export function prevNum(nStr: string): string {
  const n = parseInt(nStr, 10)
  return String(n === 0 ? 99999 : n - 1).padStart(5, '0')
}

export function nextNum(nStr: string): string {
  const n = parseInt(nStr, 10)
  return String(n === 99999 ? 0 : n + 1).padStart(5, '0')
}

export interface HistoricalEvaluationResult {
  found: boolean
  prizePerDecimoCents: number
  prizeCategory?: string
  /**
   * Navidad: false si para ese año no tenemos la lista de la pedrea (hoy está en todos los
   * años del histórico, 2020–2025); el resultado podría no incluir un premio de 100 € por
   * décimo. El Niño no tiene pedrea.
   */
  pedreaIncluded?: boolean
}

const pedreaCache = new Map<string, Set<string>>()

/** Números de la pedrea de Navidad de un año, o null si no los tenemos. */
export function getNavidadPedrea(drawDate: string): Set<string> | null {
  const raw = NAVIDAD_PEDREA[drawDate]
  if (!raw) return null
  let set = pedreaCache.get(drawDate)
  if (!set) {
    set = new Set(decodeNavidadPedrea(raw))
    pedreaCache.set(drawDate, set)
  }
  return set
}

/**
 * Evalúa un número en los sorteos históricos oficiales (Navidad 2020–2025, El Niño 2020–2026).
 */
export function evaluateHistoricalDraw(
  drawDate: string,
  drawType: string,
  ticketNumber: string
): HistoricalEvaluationResult {
  const trimmed = String(ticketNumber ?? '').trim()
  if (!/^\d{1,5}$/.test(trimmed)) {
    return { found: false, prizePerDecimoCents: 0 }
  }
  const cleanNumber = trimmed.padStart(5, '0')

  const isNavidad =
    drawType === 'NAVIDAD' || drawDate.endsWith('-12-22') || Boolean(NAVIDAD_DRAWS[drawDate])
  const isElNino =
    drawType === 'EL_NINO' || drawDate.endsWith('-01-06') || Boolean(EL_NINO_DRAWS[drawDate])

  if (isNavidad && NAVIDAD_DRAWS[drawDate]) {
    return evaluateNavidadDraw(cleanNumber, NAVIDAD_DRAWS[drawDate], getNavidadPedrea(drawDate))
  }
  if (isElNino && EL_NINO_DRAWS[drawDate]) {
    return evaluateElNinoDraw(cleanNumber, EL_NINO_DRAWS[drawDate])
  }
  return { found: false, prizePerDecimoCents: 0 }
}

function finish(
  totalCents: number,
  categories: string[],
  pedreaIncluded: boolean
): HistoricalEvaluationResult {
  return {
    found: true,
    prizePerDecimoCents: totalCents,
    prizeCategory: totalCents > 0 ? categories.join(' + ') : 'Sin premio',
    pedreaIncluded,
  }
}

/**
 * Lotería de Navidad (importes por décimo de 20 €). Reglas comprobadas contra el listado
 * completo de 2025 y contra el reparto oficial (14.000.000 € por serie):
 * - Premios mayores (1.º a 5.º): incompatibles entre sí.
 * - Aproximaciones (±1 del 1.º, 2.º y 3.º), centenas (1.º, 2.º, 3.º y cada 4.º),
 *   dos últimas cifras (1.º, 2.º y 3.º), reintegro (última cifra del 1.º) y pedrea son
 *   acumulables entre sí y con los premios mayores. Un número no cobra la centena ni la
 *   terminación de su propio premio, y el Gordo no cobra reintegro.
 */
export function evaluateNavidadDraw(
  num: string,
  draw: HistoricalNavidadDraw,
  pedrea: Set<string> | null = null
): HistoricalEvaluationResult {
  let totalCents = 0
  const categories: string[] = []
  const add = (cents: number, label: string) => {
    totalCents += cents
    categories.push(label)
  }

  if (num === draw.first) add(40_000_000, '1.º Premio (El Gordo)')
  else if (num === draw.second) add(12_500_000, '2.º Premio')
  else if (num === draw.third) add(5_000_000, '3.º Premio')
  else if (draw.fourths.includes(num)) add(2_000_000, '4.º Premio')
  else if (draw.fifths.includes(num)) add(600_000, '5.º Premio')

  if (num === prevNum(draw.first) || num === nextNum(draw.first)) add(200_000, 'Aproximación 1.º Premio')
  if (num === prevNum(draw.second) || num === nextNum(draw.second)) add(125_000, 'Aproximación 2.º Premio')
  if (num === prevNum(draw.third) || num === nextNum(draw.third)) add(96_000, 'Aproximación 3.º Premio')

  const centena = num.slice(0, 3)
  if (num !== draw.first && centena === draw.first.slice(0, 3)) add(10_000, 'Centena 1.º Premio')
  if (num !== draw.second && centena === draw.second.slice(0, 3)) add(10_000, 'Centena 2.º Premio')
  if (num !== draw.third && centena === draw.third.slice(0, 3)) add(10_000, 'Centena 3.º Premio')
  for (const fourth of draw.fourths) {
    if (num !== fourth && centena === fourth.slice(0, 3)) add(10_000, 'Centena 4.º Premio')
  }

  const last2 = num.slice(-2)
  if (num !== draw.first && last2 === draw.first.slice(-2)) add(10_000, 'Dos últimas cifras 1.º Premio')
  if (num !== draw.second && last2 === draw.second.slice(-2)) add(10_000, 'Dos últimas cifras 2.º Premio')
  if (num !== draw.third && last2 === draw.third.slice(-2)) add(10_000, 'Dos últimas cifras 3.º Premio')

  if (num !== draw.first && num.slice(-1) === draw.first.slice(-1)) add(2_000, 'Reintegro')

  if (pedrea?.has(num)) add(10_000, 'Pedrea')

  return finish(totalCents, categories, pedrea !== null)
}

/**
 * Sorteo de El Niño (importes por décimo de 20 €). Reglas comprobadas contra el listado
 * completo verificado de 2026 (0 diferencias en los 100.000 números):
 * - Premios mayores (1.º, 2.º y 3.º): no acumulan ningún otro premio.
 * - El resto acumula todo lo que le corresponda: aproximaciones (±1 del 1.º y 2.º),
 *   centenas (1.º, 2.º y 3.º), dos últimas cifras del 1.º, tres últimas cifras del 1.º y
 *   del 2.º, extracciones de 4, 3 y 2 cifras y reintegros.
 */
export function evaluateElNinoDraw(num: string, draw: HistoricalElNinoDraw): HistoricalEvaluationResult {
  if (num === draw.first) return finish(20_000_000, ['1.º Premio (El Niño)'], true)
  if (num === draw.second) return finish(7_500_000, ['2.º Premio'], true)
  if (num === draw.third) return finish(2_500_000, ['3.º Premio'], true)

  let totalCents = 0
  const categories: string[] = []
  const add = (cents: number, label: string) => {
    totalCents += cents
    categories.push(label)
  }

  if (num === prevNum(draw.first) || num === nextNum(draw.first)) add(120_000, 'Aproximación 1.º Premio')
  if (num === prevNum(draw.second) || num === nextNum(draw.second)) add(61_000, 'Aproximación 2.º Premio')

  const centena = num.slice(0, 3)
  if (centena === draw.first.slice(0, 3)) add(10_000, 'Centena 1.º Premio')
  if (centena === draw.second.slice(0, 3)) add(10_000, 'Centena 2.º Premio')
  if (centena === draw.third.slice(0, 3)) add(10_000, 'Centena 3.º Premio')

  if (num.slice(-2) === draw.first.slice(-2)) add(10_000, 'Dos últimas cifras 1.º Premio')
  if (num.slice(-3) === draw.first.slice(-3)) add(10_000, 'Tres últimas cifras 1.º Premio')
  if (num.slice(-3) === draw.second.slice(-3)) add(10_000, 'Tres últimas cifras 2.º Premio')

  for (const x of draw.fourDigits) if (num.slice(-4) === x) add(35_000, 'Terminación 4 cifras')
  for (const x of draw.threeDigits) if (num.slice(-3) === x) add(10_000, 'Terminación 3 cifras')
  for (const x of draw.twoDigits) if (num.slice(-2) === x) add(4_000, 'Terminación 2 cifras')
  for (const x of draw.reintegros) if (num.slice(-1) === x) add(2_000, 'Reintegro')

  return finish(totalCents, categories, true)
}
