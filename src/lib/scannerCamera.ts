/**
 * Ajustes de cámara del escáner de décimos (funciones puras, sin DOM).
 * - Elige la cámara trasera principal (1x) y descarta ultra gran angular, macro y teleobjetivo.
 * - Restricciones de vídeo en alta resolución con alternativa relajada.
 * - Zoom inicial suave y niveles 1x / 1.5x / 2x dentro del rango del dispositivo.
 */

export interface CameraDeviceLike {
  deviceId: string
  label: string
  kind?: string
}

export interface ZoomRange {
  min: number
  max: number
  step?: number
}

/** Lentes que no sirven para leer códigos de cerca: ultra gran angular (0.5x/0.6x), macro y teleobjetivo. */
export const EXCLUDED_LENS_PATTERN = /ultra|wide|0[.,]5|0[.,]6|macro|tele/i
const REAR_PATTERN = /back|rear|environment|trasera|posterior/i
const FRONT_PATTERN = /front|user|frontal|selfie/i
const ANDROID_CAMERA_INDEX = /camera2?\s*(\d+)/i

export const SCANNER_ZOOM_TARGET = 1.5
export const SCANNER_ZOOM_LEVELS = [1, 1.5, 2] as const

/** Formatos de los décimos (code_128 / itf / code_39) y de las invitaciones (qr_code). */
export const SCANNER_NATIVE_FORMATS = ['qr_code', 'code_128', 'itf', 'code_39'] as const

/**
 * Devuelve el deviceId de la cámara trasera principal, o null si no se puede decidir
 * (sin etiquetas, sin permiso o solo lentes descartadas): entonces se usa facingMode.
 */
export function pickMainRearCamera(devices: readonly CameraDeviceLike[] | null | undefined): string | null {
  const videos = (devices ?? []).filter(
    (d) => (d.kind === undefined || d.kind === 'videoinput') && d.deviceId && d.label
  )
  const rear = videos.filter((d) => REAR_PATTERN.test(d.label) && !FRONT_PATTERN.test(d.label))
  const candidates = rear.filter((d) => !EXCLUDED_LENS_PATTERN.test(d.label))
  if (candidates.length === 0) return null

  // En Android («camera2 0, facing back») la principal suele ser el índice más bajo.
  const indexOf = (label: string) => {
    const m = ANDROID_CAMERA_INDEX.exec(label)
    return m ? Number(m[1]) : Number.POSITIVE_INFINITY
  }
  const sorted = candidates
    .map((d, order) => ({ d, order, index: indexOf(d.label) }))
    .sort((a, b) => (a.index === b.index ? a.order - b.order : a.index - b.index))
  return sorted[0].d.deviceId
}

/**
 * Restricciones de vídeo del escáner. `strict` pide mínimo 1280x720; la versión relajada
 * (para cámaras que no lo admiten) solo indica el ideal.
 */
export function buildScannerVideoConstraints(
  deviceId: string | null,
  strict: boolean
): MediaTrackConstraints {
  const base: MediaTrackConstraints = deviceId
    ? { deviceId: { exact: deviceId } }
    : { facingMode: { ideal: 'environment' } }
  return strict
    ? { ...base, width: { ideal: 1920, min: 1280 }, height: { ideal: 1080, min: 720 } }
    : { ...base, width: { ideal: 1920 }, height: { ideal: 1080 } }
}

/** Plan de intentos de arranque: primero la cámara elegida en alta resolución, luego alternativas. */
export function scannerAttemptConstraints(attempt: number, deviceId: string | null): MediaTrackConstraints {
  if (attempt === 0) return buildScannerVideoConstraints(deviceId, true)
  if (attempt === 1) return buildScannerVideoConstraints(null, true)
  return buildScannerVideoConstraints(null, false)
}

function toZoomRange(range: unknown): ZoomRange | null {
  if (!range || typeof range !== 'object') return null
  const r = range as Partial<ZoomRange>
  if (typeof r.min !== 'number' || typeof r.max !== 'number') return null
  if (!Number.isFinite(r.min) || !Number.isFinite(r.max) || r.max <= r.min) return null
  return { min: r.min, max: r.max, step: typeof r.step === 'number' && r.step > 0 ? r.step : undefined }
}

function clampToRange(value: number, range: ZoomRange): number {
  const clamped = Math.min(range.max, Math.max(range.min, value))
  if (!range.step) return Math.round(clamped * 100) / 100
  const snapped = range.min + Math.round((clamped - range.min) / range.step) * range.step
  return Math.round(Math.min(range.max, Math.max(range.min, snapped)) * 100) / 100
}

/** Zoom inicial suave (1.5x) dentro del rango, o null si el dispositivo no admite zoom útil. */
export function computeInitialZoom(range: unknown, target: number = SCANNER_ZOOM_TARGET): number | null {
  const r = toZoomRange(range)
  if (!r || r.max < 1.2) return null
  return clampToRange(target, r)
}

/** Niveles de zoom que admite el dispositivo (1x / 1.5x / 2x ajustados al rango, sin duplicados). */
export function availableZoomLevels(range: unknown): number[] {
  const r = toZoomRange(range)
  if (!r || r.max < 1.2) return []
  const levels: number[] = []
  for (const level of SCANNER_ZOOM_LEVELS) {
    const value = clampToRange(level, r)
    if (!levels.some((l) => Math.abs(l - value) < 0.05)) levels.push(value)
  }
  return levels.length > 1 ? levels : []
}

/** Siguiente nivel del botón de zoom (cíclico). */
export function nextZoomLevel(current: number | null, levels: readonly number[]): number | null {
  if (levels.length === 0) return null
  if (current === null) return levels[0]
  const idx = levels.findIndex((l) => Math.abs(l - current) < 0.05)
  return levels[(idx + 1) % levels.length]
}

/** Etiqueta del botón de zoom: «1x», «1.5x», «2x». */
export function formatZoomLabel(zoom: number | null): string {
  if (zoom === null) return '1x'
  const rounded = Math.round(zoom * 10) / 10
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}x`
}

/** Si el autoenfoque continuo está disponible en las capacidades de la pista. */
export function supportsContinuousFocus(capabilities: unknown): boolean {
  const modes = (capabilities as { focusMode?: unknown } | null)?.focusMode
  return Array.isArray(modes) && modes.includes('continuous')
}

/** Si la linterna está disponible en las capacidades de la pista. */
export function supportsTorch(capabilities: unknown): boolean {
  return (capabilities as { torch?: unknown } | null)?.torch === true
}

export interface ScanRegion {
  sx: number
  sy: number
  sWidth: number
  sHeight: number
  outWidth: number
  outHeight: number
}

/**
 * Recorte central del vídeo, en píxeles reales de la cámara, para la pasada de lectura en alta
 * resolución. Mismas proporciones que el recuadro guía: apaisado (2:1) para el código de barras
 * del décimo y cuadrado para el QR de invitación. La salida se limita a `maxOutputWidth` px.
 */
export function computeHighResScanRegion(
  videoWidth: number,
  videoHeight: number,
  mode: 'TICKET_BARCODE' | 'INVITE_QR',
  maxOutputWidth = 1280
): ScanRegion | null {
  if (!(videoWidth > 0) || !(videoHeight > 0)) return null
  let sWidth: number
  let sHeight: number
  if (mode === 'INVITE_QR') {
    sWidth = sHeight = Math.floor(Math.min(videoWidth, videoHeight) * 0.7)
  } else {
    sWidth = Math.floor(videoWidth * 0.9)
    sHeight = Math.min(Math.floor(sWidth * 0.5), Math.floor(videoHeight * 0.9))
  }
  const scale = Math.min(1, maxOutputWidth / sWidth)
  return {
    sx: Math.floor((videoWidth - sWidth) / 2),
    sy: Math.floor((videoHeight - sHeight) / 2),
    sWidth,
    sHeight,
    outWidth: Math.max(1, Math.round(sWidth * scale)),
    outHeight: Math.max(1, Math.round(sHeight * scale)),
  }
}

/**
 * Mensaje para el usuario cuando la cámara no arranca tras los reintentos. html5-qrcode a veces
 * entrega el error como texto («Error getting userMedia, error = NotFoundError: …»), así que el
 * tipo se busca también dentro del mensaje.
 */
export function cameraStartErrorMessage(err: unknown, isPermissionError: boolean): string {
  if (isPermissionError) {
    return 'Permiso de cámara denegado. Actívalo en los ajustes del móvil o del navegador, o introduce el décimo a mano.'
  }
  const raw = `${err instanceof Error ? `${err.name} ${err.message}` : String(err)}`
  if (/NotFoundError|DevicesNotFoundError|Requested device not found/i.test(raw)) {
    return 'No se ha encontrado ninguna cámara en este dispositivo. Puedes subir una foto del décimo o introducirlo a mano.'
  }
  if (/NotReadableError|TrackStartError|Could not start video source/i.test(raw)) {
    return 'La cámara está ocupada por otra aplicación. Ciérrala y pulsa reintentar.'
  }
  return 'No se ha podido activar la cámara. Pulsa reintentar para volver a intentarlo.'
}
