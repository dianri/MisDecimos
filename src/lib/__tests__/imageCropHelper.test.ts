import test from 'node:test'
import assert from 'node:assert/strict'
import { computeViewfinderCropRect } from '../imageCropHelper.ts'

test('computeViewfinderCropRect - recorta sensor vertical 1080x1920 al visor horizontal 360x220', () => {
  const crop = computeViewfinderCropRect({
    videoWidth: 1080,
    videoHeight: 1920,
    clientWidth: 360,
    clientHeight: 220,
  })

  assert.equal(crop.sx, 0)
  assert.equal(crop.sWidth, 1080)
  assert.ok(crop.sHeight < 1920)
  assert.equal(crop.sHeight, 660)
  assert.ok(crop.sy > 0)
  assert.equal(crop.sy, 630)
  assert.equal(crop.targetWidth, 1080)
  assert.equal(crop.targetHeight, 660)
})

test('computeViewfinderCropRect - ajusta recorte al marco guia interior y limita ancho maximo a 1280 px', () => {
  const cropWithGuide = computeViewfinderCropRect({
    videoWidth: 1080,
    videoHeight: 1920,
    clientWidth: 360,
    clientHeight: 220,
    guideRect: {
      left: 36,
      top: 22,
      width: 288,
      height: 176,
    },
  })

  assert.equal(cropWithGuide.sx, 108)
  assert.equal(cropWithGuide.sy, 696)
  assert.equal(cropWithGuide.sWidth, 864)
  assert.equal(cropWithGuide.sHeight, 528)

  const highResCrop = computeViewfinderCropRect({
    videoWidth: 3840,
    videoHeight: 2160,
    clientWidth: 360,
    clientHeight: 220,
    maxOutputWidth: 1280,
  })

  assert.equal(highResCrop.targetWidth, 1280)
  assert.ok(highResCrop.targetHeight < 1280)
})

test('computeViewfinderCropRect - visor 16:10 y marco exterior 1.64:1 sobre sensor 1080x1920 produce panoramica centrada', () => {
  // Visor horizontal 360x225 (aspect-[16/10]), marco 90% ancho (324px) y ratio 1.64:1 (~198px alto)
  const crop = computeViewfinderCropRect({
    videoWidth: 1080,
    videoHeight: 1920,
    clientWidth: 360,
    clientHeight: 225,
    guideRect: {
      left: 18,
      top: 13.5,
      width: 324,
      height: 198,
    },
    maxOutputWidth: 1280,
  })

  assert.ok(crop.sWidth > crop.sHeight, 'La captura del décimo debe ser horizontal')
  const ratio = crop.sWidth / crop.sHeight
  assert.ok(ratio >= 1.55 && ratio <= 1.72, `Ratio esperado ~1.64:1, obtenido ${ratio.toFixed(2)}`)
  assert.ok(crop.sx > 0 && crop.sy > 0, 'El recorte debe centrarse en el marco del billete')
  assert.ok(crop.targetWidth <= 1280 && crop.targetWidth > crop.targetHeight)
})
