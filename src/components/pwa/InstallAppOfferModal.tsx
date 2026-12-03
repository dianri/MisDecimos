import React, { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'

interface InstallAppOfferModalProps {
  isOpen: boolean
  isWorking?: boolean
  /** Instalar la app; recibe si se marcó «No volver a mostrar». */
  onInstall: (neverShowAgain: boolean) => void
  /** Seguir en el navegador; recibe si se marcó «No volver a mostrar». */
  onCancel: (neverShowAgain: boolean) => void
}

/**
 * Modal centrado que se muestra al pulsar «Verificar y entrar» si la app no está instalada.
 * El botón principal instala; «Ahora no» (más discreto) continúa con el acceso normal.
 */
export const InstallAppOfferModal: React.FC<InstallAppOfferModalProps> = ({
  isOpen,
  isWorking = false,
  onInstall,
  onCancel,
}) => {
  const [neverShowAgain, setNeverShowAgain] = useState(false)

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-offer-title"
    >
      <div className="w-full max-w-sm bg-white dark:bg-[#1D1D1F] rounded-[22px] shadow-2xl border border-black/[0.06] dark:border-white/[0.08] p-6 space-y-5 text-center">
        <img
          src="/logo-4mills.png"
          alt=""
          className="w-16 h-16 rounded-2xl object-contain shadow-md mx-auto"
          width={64}
          height={64}
        />
        <div className="space-y-1.5">
          <h2 id="install-offer-title" className="text-lg font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7]">
            Instala Mis Décimos
          </h2>
          <p className="text-xs leading-relaxed text-[#1D1D1F]/65 dark:text-[#F5F5F7]/65">
            Tenla a un toque desde la pantalla de inicio, a pantalla completa y con avisos de tus
            décimos y premios.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onInstall(neverShowAgain)}
          disabled={isWorking}
          className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-sm font-bold shadow-md active:scale-98 transition disabled:opacity-60 disabled:pointer-events-none cursor-pointer"
        >
          {isWorking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          <span>Instalar la aplicación</span>
        </button>

        <button
          type="button"
          onClick={() => onCancel(neverShowAgain)}
          disabled={isWorking}
          className="mx-auto block text-xs font-semibold text-[#1D1D1F]/55 dark:text-[#F5F5F7]/55 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7] underline underline-offset-2 disabled:opacity-60 cursor-pointer"
        >
          Ahora no, seguir en el navegador
        </button>

        <label className="flex items-center justify-center gap-2 text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={neverShowAgain}
            onChange={(e) => setNeverShowAgain(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-black/20 accent-[#3A5245] cursor-pointer"
          />
          No volver a mostrar
        </label>
      </div>
    </div>
  )
}
