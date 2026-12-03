import React, { Suspense, lazy, useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import type { BarcodeScannerModalProps } from './BarcodeScannerModal'

/**
 * Escáner bajo demanda: el código del escáner (html5-qrcode, ~350 KB) ya no se descarga al
 * abrir la app. Se precarga en segundo plano cuando el navegador está libre y, en cualquier
 * caso, al abrir la cámara por primera vez. Desde ese momento el modal queda montado igual
 * que antes (devuelve null cuando está cerrado y libera la cámara al cerrarse).
 */
let scannerModule: Promise<typeof import('./BarcodeScannerModal')> | null = null
let lastLoadFailed = false

export function preloadBarcodeScanner(): Promise<typeof import('./BarcodeScannerModal')> {
  if (!scannerModule) {
    scannerModule = import('./BarcodeScannerModal').catch((err) => {
      // Permite reintentar si la descarga falló (p. ej. sin conexión y sin caché)
      scannerModule = null
      throw err
    })
  }
  return scannerModule
}

const ScannerLoadError: React.FC<BarcodeScannerModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null
  return (
    <ScannerShell onClose={onClose}>
      <p className="text-sm text-center text-[#F5F5F7]/80">
        No se ha podido cargar el escáner. Comprueba la conexión y vuelve a intentarlo.
      </p>
    </ScannerShell>
  )
}

function loadScannerComponent() {
  return preloadBarcodeScanner()
    .then((m) => ({ default: m.BarcodeScannerModal }))
    .catch((err) => {
      console.error('[scanner] No se pudo cargar el escáner:', err)
      lastLoadFailed = true
      return { default: ScannerLoadError }
    })
}

const ScannerShell: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
    <div className="relative w-full max-w-sm rounded-3xl bg-[#1D1D1F] border border-[#F5F5F7]/10 text-[#F5F5F7] shadow-2xl p-6 flex flex-col items-center gap-3">
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute top-3 right-3 p-2 rounded-full hover:bg-white/10"
      >
        <X className="w-5 h-5" />
      </button>
      {children}
    </div>
  </div>
)

export const LazyBarcodeScannerModal: React.FC<BarcodeScannerModalProps> = (props) => {
  // Lazy por instancia para que un fallo de descarga se pueda reintentar al volver a abrir
  const [Scanner, setScanner] = useState<React.LazyExoticComponent<
    React.ComponentType<BarcodeScannerModalProps>
  > | null>(null)

  // Precarga en segundo plano cuando el navegador está libre (la apertura sigue siendo inmediata)
  useEffect(() => {
    const idle = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback
    const run = () => {
      preloadBarcodeScanner().catch(() => {})
    }
    if (idle) {
      const id = idle(run, { timeout: 5000 })
      return () => (globalThis as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(id)
    }
    const timer = setTimeout(run, 3000)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (props.isOpen && !Scanner) {
      lastLoadFailed = false
      setScanner(() => lazy(loadScannerComponent))
    } else if (!props.isOpen && Scanner && lastLoadFailed) {
      // Tras un fallo de descarga, al cerrar se descarta para reintentar en la próxima apertura
      setScanner(null)
    }
  }, [props.isOpen, Scanner])

  if (!Scanner) {
    if (!props.isOpen) return null
    return (
      <ScannerShell onClose={props.onClose}>
        <Loader2 className="w-6 h-6 animate-spin" />
        <p className="text-sm">Abriendo cámara…</p>
      </ScannerShell>
    )
  }

  return (
    <Suspense
      fallback={
        props.isOpen ? (
          <ScannerShell onClose={props.onClose}>
            <Loader2 className="w-6 h-6 animate-spin" />
            <p className="text-sm">Abriendo cámara…</p>
          </ScannerShell>
        ) : null
      }
    >
      <Scanner {...props} />
    </Suspense>
  )
}
