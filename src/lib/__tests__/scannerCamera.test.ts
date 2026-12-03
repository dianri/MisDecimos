import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  availableZoomLevels,
  buildScannerVideoConstraints,
  computeInitialZoom,
  formatZoomLabel,
  nextZoomLevel,
  pickMainRearCamera,
  scannerAttemptConstraints,
  supportsContinuousFocus,
  supportsTorch,
} from '../scannerCamera.ts'

test('pickMainRearCamera - Samsung: elige camera2 0 y descarta la ultra gran angular', () => {
  const devices = [
    { deviceId: 'f', label: 'camera2 1, facing front', kind: 'videoinput' },
    { deviceId: 'uw', label: 'camera2 2, facing back, ultra wide', kind: 'videoinput' },
    { deviceId: 'main', label: 'camera2 0, facing back', kind: 'videoinput' },
    { deviceId: 'tele', label: 'camera2 3, facing back', kind: 'videoinput' },
    { deviceId: 'mic', label: 'Micrófono', kind: 'audioinput' },
  ]
  assert.equal(pickMainRearCamera(devices), 'main')
})

test('pickMainRearCamera - iPhone: «Back Camera» frente a ultra gran angular y teleobjetivo', () => {
  const devices = [
    { deviceId: 'uw', label: 'Back Ultra Wide Camera', kind: 'videoinput' },
    { deviceId: 'dw', label: 'Back Dual Wide Camera', kind: 'videoinput' },
    { deviceId: 'tl', label: 'Back Telephoto Camera', kind: 'videoinput' },
    { deviceId: 'main', label: 'Back Camera', kind: 'videoinput' },
    { deviceId: 'front', label: 'Front Camera', kind: 'videoinput' },
  ]
  assert.equal(pickMainRearCamera(devices), 'main')
})

test('pickMainRearCamera - descarta 0.5x, 0,6x y macro; sin etiquetas devuelve null', () => {
  assert.equal(
    pickMainRearCamera([
      { deviceId: 'a', label: 'Rear camera 0.5x', kind: 'videoinput' },
      { deviceId: 'b', label: 'Cámara trasera 0,6x', kind: 'videoinput' },
      { deviceId: 'c', label: 'Rear macro camera', kind: 'videoinput' },
      { deviceId: 'd', label: 'Cámara trasera', kind: 'videoinput' },
    ]),
    'd'
  )
  assert.equal(pickMainRearCamera([{ deviceId: 'x', label: '', kind: 'videoinput' }]), null)
  assert.equal(pickMainRearCamera([{ deviceId: 'uw', label: 'back ultra wide', kind: 'videoinput' }]), null)
  assert.equal(pickMainRearCamera(null), null)
})

test('restricciones de vídeo: cámara elegida en alta resolución y alternativas con facingMode', () => {
  assert.deepEqual(buildScannerVideoConstraints('main', true), {
    deviceId: { exact: 'main' },
    width: { ideal: 1920, min: 1280 },
    height: { ideal: 1080, min: 720 },
  })
  assert.deepEqual(scannerAttemptConstraints(0, null), {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1920, min: 1280 },
    height: { ideal: 1080, min: 720 },
  })
  assert.deepEqual(scannerAttemptConstraints(1, 'main').facingMode, { ideal: 'environment' })
  assert.deepEqual(scannerAttemptConstraints(2, 'main'), {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1920 },
    height: { ideal: 1080 },
  })
})

test('zoom: inicial 1.5x dentro del rango y niveles 1x / 1.5x / 2x', () => {
  assert.equal(computeInitialZoom({ min: 1, max: 8, step: 0.1 }), 1.5)
  assert.equal(computeInitialZoom({ min: 1, max: 1.3, step: 0.1 }), 1.3)
  assert.equal(computeInitialZoom({ min: 1, max: 1 }), null)
  assert.equal(computeInitialZoom(undefined), null)
  assert.deepEqual(availableZoomLevels({ min: 1, max: 10, step: 0.1 }), [1, 1.5, 2])
  assert.deepEqual(availableZoomLevels({ min: 1, max: 1.6, step: 0.1 }), [1, 1.5, 1.6])
  assert.deepEqual(availableZoomLevels({ min: 1, max: 1.1 }), [])
  assert.equal(nextZoomLevel(1.5, [1, 1.5, 2]), 2)
  assert.equal(nextZoomLevel(2, [1, 1.5, 2]), 1)
  assert.equal(nextZoomLevel(null, []), null)
  assert.equal(formatZoomLabel(1.5), '1.5x')
  assert.equal(formatZoomLabel(2), '2x')
  assert.equal(formatZoomLabel(null), '1x')
})

test('capacidades: autoenfoque continuo y linterna', () => {
  assert.equal(supportsContinuousFocus({ focusMode: ['manual', 'continuous'] }), true)
  assert.equal(supportsContinuousFocus({ focusMode: ['manual'] }), false)
  assert.equal(supportsContinuousFocus(null), false)
  assert.equal(supportsTorch({ torch: true }), true)
  assert.equal(supportsTorch({}), false)
})

test('BarcodeScannerModal - formatos restringidos, lector nativo con respaldo y marco apaisado', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/tickets/BarcodeScannerModal.tsx'), 'utf8')
  assert.ok(src.includes('useBarCodeDetectorIfSupported: true'))
  assert.ok(!src.includes('Html5QrcodeSupportedFormats.EAN_13'))
  for (const f of ['QR_CODE', 'CODE_128', 'ITF', 'CODE_39']) {
    assert.ok(src.includes(`Html5QrcodeSupportedFormats.${f}`), f)
  }
  assert.ok(src.includes("'w-72 h-36'"), 'marco del décimo más apaisado')
  assert.ok(src.includes('pickMainRearCamera') && src.includes('scannerAttemptConstraints'))
})

test('computeHighResScanRegion - recorte a resolución real de la cámara', async () => {
  const { computeHighResScanRegion } = await import('../scannerCamera.ts')
  assert.deepEqual(computeHighResScanRegion(1920, 1080, 'TICKET_BARCODE'), {
    sx: 96, sy: 108, sWidth: 1728, sHeight: 864, outWidth: 1280, outHeight: 640,
  })
  // Vídeo vertical (móvil en retrato): el alto no supera el 90 % del fotograma
  assert.deepEqual(computeHighResScanRegion(720, 1280, 'TICKET_BARCODE'), {
    sx: 36, sy: 478, sWidth: 648, sHeight: 324, outWidth: 648, outHeight: 324,
  })
  const qr = computeHighResScanRegion(1280, 720, 'INVITE_QR')
  assert.equal(qr?.sWidth, 503)
  assert.equal(qr?.sHeight, 503)
  assert.equal(computeHighResScanRegion(0, 0, 'INVITE_QR'), null)
})
