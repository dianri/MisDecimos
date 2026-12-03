import React, { useEffect, useRef, useState, useCallback } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import { classifyScannedPayload } from '../../lib/scanPayloadClassifier'
import { computeViewfinderCropRect } from '../../lib/imageCropHelper'
import {
  computeBlobSha256Hex,
  type ScannedTicketPhoto,
} from '../../lib/scannedPhotoHelper'
import {
  availableZoomLevels,
  computeHighResScanRegion,
  computeInitialZoom,
  formatZoomLabel,
  nextZoomLevel,
  pickMainRearCamera,
  scannerAttemptConstraints,
  supportsContinuousFocus,
  supportsTorch,
} from '../../lib/scannerCamera'
import { X, Camera, AlertCircle, RefreshCw, KeyRound, Flashlight, FlashlightOff } from 'lucide-react'
import { DecimoIcon } from '../icons/DecimoIcon'

export type { ScannedTicketPhoto }

export interface BarcodeScannerModalProps {
  isOpen: boolean
  mode: 'TICKET_BARCODE' | 'INVITE_QR'
  onClose: () => void
  onScanSuccess: (decodedText: string, scannedPhoto?: ScannedTicketPhoto | null) => void
  onManualEntry?: () => void
  onHaveCode?: () => void
}

// Solo los formatos de los décimos (Code 128 / ITF / Code 39) y de las invitaciones (QR):
// menos formatos = más rapidez y precisión por fotograma.
const UNIFIED_SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.CODE_39,
]

type ExtendedConstraintSet = MediaTrackConstraintSet & {
  focusMode?: string
  zoom?: number
  torch?: boolean
}

// Decodificador interno de html5-qrcode (BarcodeDetector nativo alternado con ZXing).
type InternalDecoder = { decodeAsync?: (canvas: HTMLCanvasElement) => Promise<{ text?: string }> }

// Intervalo de la pasada de lectura en alta resolución (ms).
const HIGH_RES_SCAN_INTERVAL_MS = 220

// Cámara trasera principal elegida en esta sesión (undefined = aún sin decidir).
let cachedMainRearCameraId: string | null | undefined

/**
 * Busca la cámara trasera principal (1x). Las etiquetas solo existen tras conceder el permiso:
 * si faltan, se pide el permiso con getCameras() y se vuelve a enumerar.
 */
async function resolveMainRearCameraId(): Promise<string | null> {
  if (cachedMainRearCameraId !== undefined) return cachedMainRearCameraId
  try {
    if (!navigator.mediaDevices?.enumerateDevices) return null
    let devices = await navigator.mediaDevices.enumerateDevices()
    if (!devices.some((d) => d.kind === 'videoinput' && d.label)) {
      await Html5Qrcode.getCameras()
      devices = await navigator.mediaDevices.enumerateDevices()
    }
    cachedMainRearCameraId = pickMainRearCamera(devices)
    return cachedMainRearCameraId
  } catch (err) {
    console.warn('No se pudo enumerar las cámaras; se usará la trasera por defecto:', err)
    return null
  }
}

// Zona de lectura de html5-qrcode alineada con el marco guía (w-56 h-56 para QR, w-72 h-36 para el décimo).
const qrboxForMode = (mode: 'TICKET_BARCODE' | 'INVITE_QR') => (viewfinderWidth: number, viewfinderHeight: number) => {
  if (mode === 'INVITE_QR') {
    const side = Math.max(50, Math.floor(Math.min(224, viewfinderWidth * 0.9, viewfinderHeight * 0.9)))
    return { width: side, height: side }
  }
  const width = Math.max(50, Math.floor(Math.min(288, viewfinderWidth * 0.9)))
  const height = Math.max(50, Math.min(Math.floor(width * 0.5), Math.floor(viewfinderHeight * 0.9)))
  return { width, height }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  mode,
  onClose,
  onScanSuccess,
  onManualEntry,
  onHaveCode,
}) => {
  useModalBackHandler({ isOpen, onClose, modalKey: 'barcode_scanner_modal' })

  // 1. Estabilizar callbacks en refs para que el ciclo de vida de la cámara dependa exclusivamente de isOpen
  const onScanSuccessRef = useRef(onScanSuccess)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onScanSuccessRef.current = onScanSuccess
  }, [onScanSuccess])
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [warningMsg, setWarningMsg] = useState<string | null>(null)
  const [showProximityHint, setShowProximityHint] = useState(false)
  const [isInitializing, setIsInitializing] = useState(true)
  const [zoomLevels, setZoomLevels] = useState<number[]>([])
  const [zoom, setZoom] = useState<number | null>(null)
  const [isTorchAvailable, setIsTorchAvailable] = useState(false)
  const [isTorchOn, setIsTorchOn] = useState(false)
  const activeTrackRef = useRef<MediaStreamTrack | null>(null)
  const highResTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const html5QrCodeRef = useRef<Html5Qrcode | null>(null)
  const warningTimerRef = useRef<NodeJS.Timeout | null>(null)
  const proximityTimerRef = useRef<NodeJS.Timeout | null>(null)
  const sessionGenerationRef = useRef(0)
  const resolvedSessionRef = useRef<number | null>(null)
  const isTransitioningRef = useRef(false)
  const readerId = useRef(`mc-scanner-${Math.random().toString(36).substring(7)}`).current

  // 2. Limpieza profunda y definitiva del hardware de cámara (detención de Html5Qrcode + parada explícita de MediaStreamTracks)
  const forceReleaseCamera = useCallback(async () => {
    activeTrackRef.current = null
    if (highResTimerRef.current) {
      clearInterval(highResTimerRef.current)
      highResTimerRef.current = null
    }
    // A. Detener y limpiar instancia de Html5Qrcode
    if (html5QrCodeRef.current) {
      try {
        if (html5QrCodeRef.current.isScanning) {
          await html5QrCodeRef.current.stop()
        }
      } catch (err) {
        console.warn('Aviso deteniendo instancia activa de Html5Qrcode:', err)
      }
      try {
        html5QrCodeRef.current.clear()
      } catch (err) {
        console.warn('Aviso limpiando instancia de Html5Qrcode:', err)
      }
      html5QrCodeRef.current = null
    }

    // B. Recorrer y detener forzosamente todas las pistas MediaStream de cualquier elemento <video>
    try {
      const container = document.getElementById(readerId)
      const videos = container
        ? container.querySelectorAll('video')
        : document.querySelectorAll(`#${readerId} video`)

      videos.forEach((video) => {
        const stream = (video as HTMLVideoElement).srcObject as MediaStream | null
        if (stream) {
          stream.getTracks().forEach((track) => {
            try {
              track.onended = null
              track.onmute = null
              track.stop()
            } catch (e) {
              console.warn('Aviso deteniendo MediaStreamTrack:', e)
            }
          })
          ;(video as HTMLVideoElement).srcObject = null
        }
      })
    } catch (err) {
      console.warn('Aviso liberando pistas de video del DOM:', err)
    }
  }, [readerId])

  // Limpiar temporizadores al desmontar
  useEffect(() => {
    return () => {
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current)
      if (proximityTimerRef.current) clearTimeout(proximityTimerRef.current)
    }
  }, [])

  // Temporizador de 4,5 s sin lectura mientras la cámara está activa
  useEffect(() => {
    if (proximityTimerRef.current) {
      clearTimeout(proximityTimerRef.current)
      proximityTimerRef.current = null
    }

    if (isOpen && !isInitializing && !errorMsg && !warningMsg) {
      setShowProximityHint(false)
      proximityTimerRef.current = setTimeout(() => {
        setShowProximityHint(true)
      }, 4500)
    } else {
      setShowProximityHint(false)
    }

    return () => {
      if (proximityTimerRef.current) {
        clearTimeout(proximityTimerRef.current)
        proximityTimerRef.current = null
      }
    }
  }, [isOpen, isInitializing, errorMsg, warningMsg])

  const captureViewfinderPhoto = useCallback(async (): Promise<ScannedTicketPhoto | null> => {
    try {
      const container = document.getElementById(readerId)
      const video = container?.querySelector('video') as HTMLVideoElement | null
      if (!video || video.videoWidth === 0 || video.videoHeight === 0) return null

      const videoRect = video.getBoundingClientRect()
      const { sx, sy, sWidth, sHeight, targetWidth, targetHeight } = computeViewfinderCropRect({
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        clientWidth: video.clientWidth || videoRect.width || video.videoWidth,
        clientHeight: video.clientHeight || videoRect.height || video.videoHeight,
        guideRect: null,
        maxOutputWidth: 1280,
      })

      const canvas = document.createElement('canvas')
      canvas.width = targetWidth
      canvas.height = targetHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) return null

      ctx.drawImage(video, sx, sy, sWidth, sHeight, 0, 0, targetWidth, targetHeight)

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
      )
      if (!blob) return null

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
      const sha256 = await computeBlobSha256Hex(blob)
      return { blob, dataUrl, sha256 }
    } catch (err) {
      console.warn('No se pudo capturar el fotograma del décimo durante el escaneo:', err)
      return null
    }
  }, [readerId])

  // 3. Manejar lectura exitosa con clasificación polimórfica y detención limpia
  const handleSuccess = useCallback(
    async (decodedText: string) => {
      const classified = classifyScannedPayload(decodedText)

      // Si no es un décimo ni una invitación reconocida, mostrar aviso inline y permitir seguir escaneando
      if (classified.kind === 'UNKNOWN') {
        setWarningMsg(classified.errorMessage)
        if (warningTimerRef.current) clearTimeout(warningTimerRef.current)
        warningTimerRef.current = setTimeout(() => {
          setWarningMsg(null)
        }, 3500)
        return
      }

      // Código válido: solo se entrega una vez por sesión de cámara (hay dos pasadas de lectura)
      if (resolvedSessionRef.current === sessionGenerationRef.current) return
      resolvedSessionRef.current = sessionGenerationRef.current

      // Código válido (TICKET o INVITE): capturar fotograma del décimo antes de liberar la cámara
      const scannedPhoto =
        classified.kind === 'TICKET' ? await captureViewfinderPhoto() : null

      setWarningMsg(null)
      setShowProximityHint(false)
      if (warningTimerRef.current) clearTimeout(warningTimerRef.current)
      if (proximityTimerRef.current) clearTimeout(proximityTimerRef.current)

      await forceReleaseCamera()
      onScanSuccessRef.current(decodedText, scannedPhoto)
    },
    [captureViewfinderPhoto, forceReleaseCamera]
  )
  const handleSuccessRef = useRef(handleSuccess)
  useEffect(() => {
    handleSuccessRef.current = handleSuccess
  }, [handleSuccess])

  // Ajustes tras arrancar: autoenfoque continuo, zoom inicial suave y linterna si existen
  const tuneActiveTrack = useCallback(async (track: MediaStreamTrack) => {
    activeTrackRef.current = track
    setZoomLevels([])
    setZoom(null)
    setIsTorchAvailable(false)
    setIsTorchOn(false)

    let capabilities: MediaTrackCapabilities = {}
    try {
      capabilities = typeof track.getCapabilities === 'function' ? track.getCapabilities() : {}
    } catch {
      capabilities = {}
    }

    if (supportsContinuousFocus(capabilities)) {
      try {
        await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as ExtendedConstraintSet] })
      } catch (err) {
        console.warn('No se pudo activar el autoenfoque continuo:', err)
      }
    }

    const zoomRange = (capabilities as { zoom?: unknown }).zoom
    const levels = availableZoomLevels(zoomRange)
    const initialZoom = computeInitialZoom(zoomRange)
    if (initialZoom !== null) {
      try {
        await track.applyConstraints({ advanced: [{ zoom: initialZoom } as ExtendedConstraintSet] })
        if (activeTrackRef.current === track) setZoom(initialZoom)
      } catch (err) {
        console.warn('No se pudo aplicar el zoom inicial:', err)
      }
    }
    if (activeTrackRef.current !== track) return
    setZoomLevels(levels)
    setIsTorchAvailable(supportsTorch(capabilities))
  }, [])

  const handleZoomToggle = useCallback(async () => {
    const track = activeTrackRef.current
    const next = nextZoomLevel(zoom, zoomLevels)
    if (!track || next === null) return
    try {
      await track.applyConstraints({ advanced: [{ zoom: next } as ExtendedConstraintSet] })
      setZoom(next)
    } catch (err) {
      console.warn('No se pudo cambiar el zoom:', err)
    }
  }, [zoom, zoomLevels])

  const handleTorchToggle = useCallback(async () => {
    const track = activeTrackRef.current
    if (!track) return
    try {
      await track.applyConstraints({ advanced: [{ torch: !isTorchOn } as ExtendedConstraintSet] })
      setIsTorchOn(!isTorchOn)
    } catch (err) {
      console.warn('No se pudo cambiar la linterna:', err)
      setIsTorchAvailable(false)
    }
  }, [isTorchOn])

  // Pasada extra en alta resolución: html5-qrcode reduce cada fotograma al tamaño en pantalla del
  // recuadro (~300 px), lo que emborrona las barras finas del décimo. Aquí se recorta la misma zona
  // a la resolución real de la cámara (hasta 1280 px) y se decodifica con su mismo decodificador.
  const startHighResScan = useCallback(
    (scanner: Html5Qrcode, container: HTMLElement, session: number) => {
      const decoder = (scanner as unknown as { qrcode?: InternalDecoder }).qrcode
      if (!decoder || typeof decoder.decodeAsync !== 'function') return
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) return
      let isBusy = false

      highResTimerRef.current = setInterval(async () => {
        if (isBusy || session !== sessionGenerationRef.current) return
        const video = container.querySelector('video') as HTMLVideoElement | null
        if (!video || video.readyState < 2) return
        const region = computeHighResScanRegion(video.videoWidth, video.videoHeight, mode)
        if (!region) return
        isBusy = true
        try {
          if (canvas.width !== region.outWidth) canvas.width = region.outWidth
          if (canvas.height !== region.outHeight) canvas.height = region.outHeight
          ctx.drawImage(video, region.sx, region.sy, region.sWidth, region.sHeight, 0, 0, region.outWidth, region.outHeight)
          const result = await decoder.decodeAsync!(canvas)
          if (result?.text && session === sessionGenerationRef.current && highResTimerRef.current) {
            handleSuccessRef.current(result.text)
          }
        } catch {
          // Fotograma sin código (operación normal)
        } finally {
          isBusy = false
        }
      }, HIGH_RES_SCAN_INTERVAL_MS)
    },
    [mode]
  )

  // 4. Arranque de cámara con reintento inteligente y suscripción a eventos de hardware
  const startCamera = useCallback(
    async (retryCount = 0): Promise<void> => {
      const currentSession = ++sessionGenerationRef.current
      isTransitioningRef.current = true
      setIsInitializing(true)
      setErrorMsg(null)
      setWarningMsg(null)

      try {
        // Liberar cualquier stream previo antes de solicitar uno nuevo
        await forceReleaseCamera()
        if (currentSession !== sessionGenerationRef.current) return

        // Esperar brevemente a que el DOM esté disponible para el contenedor
        let container = document.getElementById(readerId)
        if (!container) {
          await new Promise((r) => setTimeout(r, 100))
          container = document.getElementById(readerId)
        }
        if (!container || currentSession !== sessionGenerationRef.current) return

        // Cámara trasera principal (no la ultra gran angular) solo en el primer intento;
        // los reintentos usan facingMode y, al final, resolución relajada.
        const mainRearCameraId = retryCount === 0 ? await resolveMainRearCameraId() : null
        if (currentSession !== sessionGenerationRef.current) return
        const videoConstraints = scannerAttemptConstraints(retryCount, mainRearCameraId)

        // BarcodeDetector nativo si existe (se alterna con el lector JS de respaldo en cada fotograma)
        const scanner = new Html5Qrcode(readerId, {
          formatsToSupport: UNIFIED_SUPPORTED_FORMATS,
          useBarCodeDetectorIfSupported: true,
          verbose: false,
        })
        html5QrCodeRef.current = scanner

        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            qrbox: qrboxForMode(mode),
            videoConstraints,
          },
          (decodedText) => {
            handleSuccess(decodedText)
          },
          () => {
            // Frame a frame sin detección (operación normal)
          }
        )

        if (currentSession !== sessionGenerationRef.current) {
          await forceReleaseCamera()
          return
        }

        // Suscribirse a eventos de interrupción de hardware del sistema operativo
        const activeVideo = container.querySelector('video') as HTMLVideoElement | null
        if (activeVideo?.srcObject) {
          const stream = activeVideo.srcObject as MediaStream
          const [videoTrack] = stream.getVideoTracks()
          if (videoTrack) void tuneActiveTrack(videoTrack)
          startHighResScan(scanner, container, currentSession)
          stream.getVideoTracks().forEach((track) => {
            const handleInterruption = () => {
              if (
                document.visibilityState === 'visible' &&
                !isTransitioningRef.current &&
                currentSession === sessionGenerationRef.current
              ) {
                console.warn('MediaStreamTrack interrumpida por el SO, recuperando cámara...')
                startCamera(0)
              }
            }
            track.onended = handleInterruption
            track.onmute = handleInterruption
          })
        }

        setIsInitializing(false)
      } catch (err: unknown) {
        console.warn(`Error iniciando cámara (intento ${retryCount + 1}):`, err)
        if (currentSession !== sessionGenerationRef.current) return

        const errorName = err instanceof Error ? err.name : String(err)
        const isPermissionError =
          errorName === 'NotAllowedError' ||
          errorName === 'PermissionDeniedError' ||
          (err instanceof Error && /permission|denied|not allowed/i.test(err.message))

        // Si no es fallo de permisos y quedan reintentos (hasta 2 reintentos, retryCount < 2)
        if (retryCount === 0) cachedMainRearCameraId = undefined
        if (!isPermissionError && retryCount < 2) {
          await forceReleaseCamera()
          await new Promise((resolve) => setTimeout(resolve, 450))
          if (currentSession !== sessionGenerationRef.current) return
          return startCamera(retryCount + 1)
        }

        // Reintentos agotados o permiso denegado: limpiar hardware y mostrar diagnóstico
        await forceReleaseCamera()
        setIsInitializing(false)

        if (isPermissionError) {
          setErrorMsg(
            'Permiso de cámara denegado. Actívalo en los ajustes del navegador o sube una foto del décimo.'
          )
        } else {
          setErrorMsg(
            'La cámara se pausó al cambiar de aplicación. Pulsa reintentar para reactivarla.'
          )
        }
      } finally {
        isTransitioningRef.current = false
      }
    },
    [readerId, forceReleaseCamera, handleSuccess, tuneActiveTrack, startHighResScan, mode]
  )

  // 5. Gestión de Segundo Plano / Primer Plano con visibilitychange
  useEffect(() => {
    if (!isOpen) return

    let resumeTimer: NodeJS.Timeout | null = null

    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'hidden') {
        if (resumeTimer) clearTimeout(resumeTimer)
        // Segundo plano: liberar cámara de forma silenciosa sin error
        await forceReleaseCamera()
      } else if (document.visibilityState === 'visible') {
        setErrorMsg(null)
        setIsInitializing(true)
        if (resumeTimer) clearTimeout(resumeTimer)
        // Primer plano: esperar 350 ms para que Android reasigne el dispositivo y relanzar
        resumeTimer = setTimeout(() => {
          startCamera(0)
        }, 350)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (resumeTimer) clearTimeout(resumeTimer)
    }
  }, [isOpen, forceReleaseCamera, startCamera])

  // 6. Ciclo de vida principal dependiente exclusivamente de isOpen
  useEffect(() => {
    let mountTimer: NodeJS.Timeout | null = null

    if (isOpen) {
      mountTimer = setTimeout(() => {
        startCamera(0)
      }, 150)
    } else {
      forceReleaseCamera()
    }

    return () => {
      if (mountTimer) clearTimeout(mountTimer)
      forceReleaseCamera()
    }
  }, [isOpen, startCamera, forceReleaseCamera])

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div
        className="w-full max-w-sm rounded-3xl bg-[#1D1D1F] border border-[#F5F5F7]/10 text-[#F5F5F7] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        role="dialog"
        aria-modal="true"
      >
        {/* Cabecera del modal */}
        <div className="flex items-center justify-between p-4 border-b border-[#F5F5F7]/10">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#3A5245]/25 text-[#7AA38D]">
              <Camera className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-bold text-[#F5F5F7]">
              {mode === 'INVITE_QR' ? 'Escanear QR de Invitación' : 'Escanear Décimo o Invitación'}
            </h3>
          </div>
          <button
            onClick={() => onCloseRef.current()}
            className="rounded-lg p-1 text-[#F5F5F7]/50 hover:bg-[#F5F5F7]/10 hover:text-[#F5F5F7] transition cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Texto guía fuera del contenedor de vídeo para no recortarse ni tapar la imagen */}
        <div className="px-4 py-2 bg-[#1D1D1F] border-b border-[#F5F5F7]/10 text-center">
          <p className="text-[11px] font-medium text-[#F5F5F7]/85 tracking-wide leading-tight">
            {mode === 'INVITE_QR'
              ? 'Apunta al código QR de invitación'
              : 'Apunta al código de barras o QR'}
          </p>
        </div>

        {/* Visor de la Cámara */}
        <div className="relative bg-[#000000] flex items-center justify-center min-h-[300px] overflow-hidden">
          {/* El elemento de video del escáner se oculta visualmente si hay error activo para evitar mostrar imagen congelada */}
          <div id={readerId} className={`w-full h-full ${errorMsg ? 'hidden' : 'block'}`} />

          {/* Banner de aviso inline si se escanea un código no reconocido */}
          {warningMsg && !errorMsg && (
            <div className="absolute top-4 inset-x-4 z-20 flex items-center gap-2 p-3 bg-[#1D1D1F]/95 border border-[#C5A880]/60 text-[#F5F5F7] text-xs rounded-xl shadow-xl backdrop-blur-xs animate-in fade-in slide-in-from-top-2 duration-200">
              <AlertCircle className="h-4 w-4 text-[#C5A880] shrink-0" />
              <span className="flex-1">{warningMsg}</span>
              <button
                type="button"
                onClick={() => setWarningMsg(null)}
                className="p-1 text-[#F5F5F7]/60 hover:text-[#F5F5F7] transition"
                aria-label="Cerrar aviso"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Aviso de proximidad tras 4,5 s sin lectura */}
          {showProximityHint && !warningMsg && !errorMsg && (
            <div className="absolute top-4 inset-x-4 z-20 flex items-center gap-2 p-3 bg-[#1D1D1F]/90 border border-[#7AA38D]/50 text-[#F5F5F7] text-[11px] leading-snug rounded-xl shadow-lg backdrop-blur-xs animate-in fade-in slide-in-from-top-2 duration-200">
              <AlertCircle className="h-4 w-4 text-[#7AA38D] shrink-0" />
              <span className="flex-1">
                Encaja el código de barras del décimo en el recuadro con buena luz.
                {zoomLevels.length > 0 ? ' Si queda pequeño, usa el zoom.' : ''}
              </span>
            </div>
          )}

          {/* Guía visual única y limpia con línea láser de barrido */}
          {!errorMsg && !isInitializing && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className={`relative border-2 border-[#3A5245] rounded-2xl shadow-lg transition-all ${
                  mode === 'INVITE_QR' ? 'w-56 h-56' : 'w-72 h-36'
                }`}
              >
                {/* Marcadores de esquina nítidos en Verde Granito claro */}
                <span className="absolute -top-0.5 -left-0.5 h-4 w-4 border-t-2 border-l-2 border-[#7AA38D] rounded-tl-xl" />
                <span className="absolute -top-0.5 -right-0.5 h-4 w-4 border-t-2 border-r-2 border-[#7AA38D] rounded-tr-xl" />
                <span className="absolute -bottom-0.5 -left-0.5 h-4 w-4 border-b-2 border-l-2 border-[#7AA38D] rounded-bl-xl" />
                <span className="absolute -bottom-0.5 -right-0.5 h-4 w-4 border-b-2 border-r-2 border-[#7AA38D] rounded-br-xl" />

                <div className="absolute inset-x-2 h-0.5 bg-gradient-to-r from-transparent via-[#7AA38D] to-transparent shadow-[0_0_8px_#3A5245] animate-pulse top-1/2 -translate-y-1/2" />
              </div>
            </div>
          )}

          {/* Zoom y linterna (solo si la cámara los admite) */}
          {!errorMsg && !isInitializing && (zoomLevels.length > 0 || isTorchAvailable) && (
            <div className="absolute bottom-3 inset-x-0 z-20 flex items-center justify-center gap-2">
              {zoomLevels.length > 0 && (
                <button
                  type="button"
                  onClick={handleZoomToggle}
                  aria-label={`Cambiar zoom (actual ${formatZoomLabel(zoom)})`}
                  className="min-w-[44px] h-9 px-3 rounded-full bg-[#1D1D1F]/75 border border-[#F5F5F7]/20 text-xs font-bold text-[#F5F5F7] backdrop-blur-sm active:scale-95 transition cursor-pointer"
                >
                  {formatZoomLabel(zoom)}
                </button>
              )}
              {isTorchAvailable && (
                <button
                  type="button"
                  onClick={handleTorchToggle}
                  aria-label={isTorchOn ? 'Apagar linterna' : 'Encender linterna'}
                  aria-pressed={isTorchOn}
                  className={`h-9 w-11 flex items-center justify-center rounded-full border backdrop-blur-sm active:scale-95 transition cursor-pointer ${
                    isTorchOn
                      ? 'bg-[#C5A880] border-[#C5A880] text-[#1D1D1F]'
                      : 'bg-[#1D1D1F]/75 border-[#F5F5F7]/20 text-[#F5F5F7]'
                  }`}
                >
                  {isTorchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
                </button>
              )}
            </div>
          )}

          {/* Estado de carga */}
          {isInitializing && !errorMsg && (
            <div className="absolute inset-0 bg-[#1D1D1F]/90 flex flex-col items-center justify-center gap-2 text-xs text-[#F5F5F7]/60 z-10">
              <RefreshCw className="h-6 w-6 animate-spin text-[#7AA38D]" />
              <span>Iniciando cámara...</span>
            </div>
          )}

          {/* Mensaje de error / diagnóstico con botón de reintento limpio */}
          {errorMsg && (
            <div className="absolute inset-4 flex flex-col items-center justify-center text-center p-5 bg-[#1D1D1F]/95 rounded-2xl border border-[#D04848]/40 space-y-3 z-30 animate-in fade-in zoom-in-95 duration-200">
              <AlertCircle className="h-8 w-8 text-[#D04848] shrink-0" />
              <p className="text-xs text-[#F5F5F7]/80 leading-relaxed max-w-xs">{errorMsg}</p>
              <button
                type="button"
                onClick={async () => {
                  setErrorMsg(null)
                  await forceReleaseCamera()
                  startCamera(0)
                }}
                className="px-4 py-2 rounded-xl bg-[#F5F5F7]/10 hover:bg-[#F5F5F7]/15 text-xs font-semibold text-[#F5F5F7] transition active:scale-95 shadow-sm cursor-pointer"
              >
                Reintentar cámara
              </button>
            </div>
          )}
        </div>

        {/* Barra de opciones inferior (shrink-0) */}
        <div className="p-4 bg-[#1D1D1F] border-t border-[#F5F5F7]/10 space-y-2 shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {(onHaveCode || onManualEntry) && (
            <div className={`grid gap-2 ${onHaveCode && onManualEntry ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {onHaveCode && (
                <button
                  type="button"
                  onClick={() => onHaveCode()}
                  className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl border border-[#C5A880]/50 bg-[#C5A880]/12 hover:bg-[#C5A880]/20 text-sm font-medium text-[#E5CFA9] transition active:scale-98 cursor-pointer"
                >
                  <KeyRound className="h-4 w-4 text-[#C5A880] shrink-0" />
                  <span className="whitespace-nowrap">Tengo un código</span>
                </button>
              )}

              {onManualEntry && (
                <button
                  type="button"
                  onClick={() => onManualEntry()}
                  className="flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl bg-[#F5F5F7]/[0.08] hover:bg-[#F5F5F7]/[0.14] border border-[#F5F5F7]/10 text-sm font-medium text-[#F5F5F7] transition active:scale-98 cursor-pointer"
                >
                  <DecimoIcon className="w-4 h-4 text-[#7AA38D] shrink-0" />
                  <span className="whitespace-nowrap">Entrada manual</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => onCloseRef.current()}
            className="w-full px-4 py-2.5 rounded-xl bg-[#F5F5F7]/[0.06] hover:bg-[#F5F5F7]/[0.12] text-xs font-medium text-[#F5F5F7]/70 transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}
