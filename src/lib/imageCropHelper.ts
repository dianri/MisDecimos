export interface CropRectInput {
  videoWidth: number
  videoHeight: number
  clientWidth: number
  clientHeight: number
  guideRect?: {
    left: number
    top: number
    width: number
    height: number
  } | null
  /** Relación de aspecto apaisada deseada sobre el ancho completo visible (ej. 1.64 para décimo) */
  targetAspectRatio?: number
  maxOutputWidth?: number
}

export interface CropRectResult {
  sx: number
  sy: number
  sWidth: number
  sHeight: number
  targetWidth: number
  targetHeight: number
}

/**
 * Calcula el rectángulo de recorte exacto (sx, sy, sWidth, sHeight) sobre el fotograma
 * nativo del vídeo teniendo en cuenta el escalado CSS `object-cover` y, si se aporta,
 * el marco guía interior del visor.
 */
export function computeViewfinderCropRect(input: CropRectInput): CropRectResult {
  const videoWidth = Math.max(1, Math.round(input.videoWidth))
  const videoHeight = Math.max(1, Math.round(input.videoHeight))
  const clientWidth = Math.max(1, input.clientWidth || videoWidth)
  const clientHeight = Math.max(1, input.clientHeight || videoHeight)
  const maxOutputWidth = Math.max(1, Math.round(input.maxOutputWidth ?? 1280))

  // Escalado object-cover: llena completamente el visor recortando los excesos centrados
  const scale = Math.max(clientWidth / videoWidth, clientHeight / videoHeight)
  const renderedWidth = videoWidth * scale
  const renderedHeight = videoHeight * scale
  const offsetX = (renderedWidth - clientWidth) / 2
  const offsetY = (renderedHeight - clientHeight) / 2

  let visLeft = 0
  let visTop = 0
  let visRight = clientWidth
  let visBottom = clientHeight

  if (input.guideRect && input.guideRect.width > 0 && input.guideRect.height > 0) {
    const clampedLeft = Math.max(0, input.guideRect.left)
    const clampedTop = Math.max(0, input.guideRect.top)
    const clampedRight = Math.min(clientWidth, input.guideRect.left + input.guideRect.width)
    const clampedBottom = Math.min(clientHeight, input.guideRect.top + input.guideRect.height)

    if (clampedRight > clampedLeft && clampedBottom > clampedTop) {
      visLeft = clampedLeft
      visTop = clampedTop
      visRight = clampedRight
      visBottom = clampedBottom
    }
  } else if (input.targetAspectRatio && input.targetAspectRatio > 0) {
    const desiredHeight = Math.min(clientHeight, clientWidth / input.targetAspectRatio)
    const verticalPad = (clientHeight - desiredHeight) / 2
    visLeft = 0
    visRight = clientWidth
    visTop = verticalPad
    visBottom = clientHeight - verticalPad
  }

  const sx = Math.max(0, Math.min(videoWidth - 1, Math.round((visLeft + offsetX) / scale)))
  const sy = Math.max(0, Math.min(videoHeight - 1, Math.round((visTop + offsetY) / scale)))
  const sWidth = Math.max(
    1,
    Math.min(videoWidth - sx, Math.round((visRight - visLeft) / scale))
  )
  const sHeight = Math.max(
    1,
    Math.min(videoHeight - sy, Math.round((visBottom - visTop) / scale))
  )

  const targetWidth = sWidth > maxOutputWidth ? maxOutputWidth : sWidth
  const targetHeight =
    sWidth > maxOutputWidth
      ? Math.max(1, Math.round((sHeight * maxOutputWidth) / sWidth))
      : sHeight

  return {
    sx,
    sy,
    sWidth,
    sHeight,
    targetWidth,
    targetHeight,
  }
}
