import React, { useState, useEffect, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { parseSelaeBarcode, type SelaeParsedTicket } from '../../lib/selaeBarcodeParser'
import { classifyScannedPayload } from '../../lib/scanPayloadClassifier'
import { LazyBarcodeScannerModal } from './LazyBarcodeScannerModal'
import type { ScannedTicketPhoto } from '../../lib/scannedPhotoHelper'
import { useModalBackHandler } from '../../hooks/useModalBackHandler'
import type { Database } from '../../types/database.types'
import { DecimoIcon } from '../icons/DecimoIcon'
import {
  buildDrawDateIso,
  extractYearFromIsoDate,
  formatDrawDateDisplay,
  getDefaultDrawYear,
  getSelectableDrawYears,
} from '../../lib/drawDateSelector'
import {
  FIXED_TICKET_PRICE_EUROS,
  FIXED_TICKET_PRICE_LABEL,
  normalizeTicketField,
  normalizeTicketNumbers,
} from '../../lib/ticketFormHelper'
import {
  X,
  Camera,
  Calendar,
  Edit3,
  Layers,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Minus,
  Plus,
} from 'lucide-react'
import { MAX_DECIMOS_PER_TICKET, normalizeDecimoCount } from '../../lib/decimoCount'

type DrawTemplate = Database['public']['Tables']['draw_templates']['Row']

export interface TicketFormModalProps {
  isOpen: boolean
  initialTab?: 'scanner' | 'manual'
  initialScannedData?: SelaeParsedTicket | null
  initialScannedPhoto?: ScannedTicketPhoto | null
  onClose: () => void
  onCreated: (ticketId: string, ticketNumber?: string) => void
  onInviteScanned?: (inviteCode: string) => void
  onRequestScanner?: () => void
  /** v1.38.0: si llega, el formulario edita ese décimo en lugar de crear uno nuevo. */
  editTicket?: EditableTicketData | null
  onUpdated?: (ticketId: string) => void
}

export interface EditableTicketData {
  id: string
  number: string
  serie: string | null
  fraccion: string | null
  draw_type: string
  draw_name: string
  draw_date: string
  decimo_count: number | null
}

export const TicketFormModal: React.FC<TicketFormModalProps> = ({
  isOpen,
  initialTab = 'manual',
  initialScannedData = null,
  initialScannedPhoto = null,
  onClose,
  onCreated,
  onInviteScanned,
  onRequestScanner,
  editTicket = null,
  onUpdated,
}) => {
  const isEditMode = Boolean(editTicket)
  useModalBackHandler({ isOpen, onClose, modalKey: 'ticket_form_modal' })

  const [tab, setTab] = useState<'scan' | 'manual'>('manual')
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [scanSuccessBanner, setScanSuccessBanner] = useState<string | null>(null)

  // Versión más reciente de handleDrawTypeChange (se asigna tras declararla) para no relanzar el efecto en cada render
  const handleDrawTypeChangeRef = useRef<
    (type: 'NAVIDAD' | 'EL_NINO', explicitDate?: string, explicitName?: string) => void
  >(() => {})

  // Sincronizar pestaña inicial, escáner y datos escaneados al abrir el modal
  useEffect(() => {
    if (isOpen) {
      if (editTicket) {
        setTab('manual')
        setIsScannerOpen(false)
        setErrorMsg(null)
        setScanSuccessBanner(null)
        setNumber(editTicket.number || '')
        setSerie(editTicket.serie || '')
        setFraccion(editTicket.fraccion || '')
        setBarcodeRaw(null)
        setOrigin('MANUAL')
        handleDrawTypeChangeRef.current(
          editTicket.draw_type === 'EL_NINO' ? 'EL_NINO' : 'NAVIDAD',
          editTicket.draw_date,
          editTicket.draw_name
        )
      } else if (initialScannedData) {
        setTab('manual')
        setIsScannerOpen(false)
        setBarcodeRaw(initialScannedData.barcodeRaw || null)
        setOrigin('BARCODE_GS1')

        if (initialScannedData.isValid) {
          setScanSuccessBanner('Código leído correctamente — Verifica los datos antes de guardar')
          setErrorMsg(null)

          const ticketNum = initialScannedData.number || initialScannedData.ticketNumber
          if (ticketNum) setNumber(ticketNum)
          const ticketSerie = initialScannedData.serie || initialScannedData.series
          if (ticketSerie) setSerie(ticketSerie)
          const ticketFraccion = initialScannedData.fraccion || initialScannedData.fraction
          if (ticketFraccion) setFraccion(ticketFraccion)
          if (initialScannedData.drawType) {
            handleDrawTypeChangeRef.current(
              initialScannedData.drawType,
              initialScannedData.drawDate,
              initialScannedData.drawName
            )
          } else if (initialScannedData.drawDate) {
            setSelectedYear(extractYearFromIsoDate(initialScannedData.drawDate))
            setHasManualYearSelection(true)
          }
        } else {
          setScanSuccessBanner(null)
          setErrorMsg(
            initialScannedData.errorMessage ||
              'Código de barras no reconocido como décimo de Lotería Nacional'
          )
        }
      } else if (initialTab === 'scanner') {
        setTab('scan')
        setIsScannerOpen(true)
        setErrorMsg(null)
        setScanSuccessBanner(null)
      } else {
        setTab('manual')
        setIsScannerOpen(false)
        setErrorMsg(null)
        setScanSuccessBanner(null)
        setNumber('')
        setSerie('')
        setFraccion('')
        setBarcodeRaw(null)
        setOrigin('MANUAL')
      }
    } else {
      setIsScannerOpen(false)
      setScanSuccessBanner(null)
    }
  }, [isOpen, initialTab, initialScannedData, initialScannedPhoto, editTicket])

  // Campos del décimo
  const [number, setNumber] = useState('')
  const [serie, setSerie] = useState('')
  const [fraccion, setFraccion] = useState('')
  const [drawType, setDrawType] = useState<'NAVIDAD' | 'EL_NINO'>('NAVIDAD')
  const [drawName, setDrawName] = useState('Sorteo Extraordinario de Navidad')
  const [selectedYear, setSelectedYear] = useState<number>(() => getDefaultDrawYear('NAVIDAD'))
  const [hasManualYearSelection, setHasManualYearSelection] = useState(false)
  const drawDate = buildDrawDateIso(drawType, selectedYear)
  const selectableYears = getSelectableDrawYears(new Date().getFullYear(), selectedYear)
  const [barcodeRaw, setBarcodeRaw] = useState<string | null>(null)
  const [origin, setOrigin] = useState<'BARCODE_GS1' | 'MANUAL'>('MANUAL')

  // Plantillas disponibles
  const [templates, setTemplates] = useState<DrawTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null)

  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Varios décimos del mismo número (1-10): fijo tras guardar
  const [decimoCount, setDecimoCount] = useState(1)
  useEffect(() => {
    if (isOpen) setDecimoCount(editTicket ? normalizeDecimoCount(editTicket.decimo_count ?? 1) : 1)
  }, [isOpen, editTicket])

  // Cargar plantillas de draw_templates
  useEffect(() => {
    async function loadTemplates() {
      try {
        const { data, error } = await supabase
          .from('draw_templates')
          .select('*')
          .eq('is_active', true)
          .order('year', { ascending: false })

        if (!error && data) {
          setTemplates(data)
          // Seleccionar plantilla por defecto
          const defaultTpl = data.find((t) => t.draw_type === 'NAVIDAD') || data[0]
          if (defaultTpl) {
            setSelectedTemplateId(defaultTpl.id)
          }
        }
      } catch (err) {
        console.warn('Error cargando plantillas:', err)
      }
    }
    loadTemplates()
  }, [])

  // Al cambiar drawType, actualizar valores por defecto
  const handleDrawTypeChange = (
    type: 'NAVIDAD' | 'EL_NINO',
    explicitDate?: string,
    explicitName?: string
  ) => {
    setDrawType(type)

    if (explicitDate) {
      setSelectedYear(extractYearFromIsoDate(explicitDate))
      setHasManualYearSelection(true)
      setDrawName(
        explicitName ||
          (type === 'NAVIDAD'
            ? 'Sorteo Extraordinario de Navidad'
            : 'Sorteo Extraordinario de El Niño')
      )
    } else if (type === 'NAVIDAD') {
      setDrawName('Sorteo Extraordinario de Navidad')
      if (!hasManualYearSelection) {
        setSelectedYear(getDefaultDrawYear('NAVIDAD'))
      }
    } else {
      setDrawName('Sorteo Extraordinario de El Niño')
      if (!hasManualYearSelection) {
        setSelectedYear(getDefaultDrawYear('EL_NINO'))
      }
    }

    // Vincular plantilla correspondiente si existe
    const matched = templates.find((t) => t.draw_type === type)
    if (matched) {
      setSelectedTemplateId(matched.id)
    }
  }
  handleDrawTypeChangeRef.current = handleDrawTypeChange

  // Manejar lectura desde el escáner de código de barras
  const handleBarcodeScanned = (
    scannedCode: string,
    _capturedPhoto?: ScannedTicketPhoto | null
  ) => {
    setIsScannerOpen(false)
    const classified = classifyScannedPayload(scannedCode)

    if (classified.kind === 'INVITE') {
      onClose()
      if (onInviteScanned) {
        onInviteScanned(classified.inviteCodeOrToken)
      }
      return
    }

    const parsed = classified.kind === 'TICKET' ? classified.parsed : parseSelaeBarcode(scannedCode)

    setBarcodeRaw(scannedCode)
    setOrigin('BARCODE_GS1')
    setTab('manual') // Pasar a formulario para confirmación visual

    if (parsed.isValid) {
      setScanSuccessBanner('Código leído correctamente — Verifica los datos antes de guardar')
      setErrorMsg(null)

      const ticketNum = parsed.number || parsed.ticketNumber
      if (ticketNum) setNumber(ticketNum)
      const ticketSerie = parsed.serie || parsed.series
      if (ticketSerie) setSerie(ticketSerie)
      const ticketFraccion = parsed.fraccion || parsed.fraction
      if (ticketFraccion) setFraccion(ticketFraccion)
      if (parsed.drawType) {
        handleDrawTypeChange(parsed.drawType, parsed.drawDate, parsed.drawName)
      } else if (parsed.drawDate) {
        setSelectedYear(extractYearFromIsoDate(parsed.drawDate))
        setHasManualYearSelection(true)
      }
    } else {
      setScanSuccessBanner(null)
      setErrorMsg(parsed.errorMessage || 'Código de barras no reconocido como décimo de Lotería Nacional')
    }
  }

  // Guardar décimo invocando create_ticket RPC
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)

    const normalized = normalizeTicketNumbers({ number, serie, fraccion })
    if (normalized.number.length !== 5) {
      setErrorMsg('El número del décimo debe tener entre 1 y 5 dígitos (00000 al 99999).')
      return
    }
    setNumber(normalized.number)
    if (normalized.serie) setSerie(normalized.serie)
    if (normalized.fraccion) setFraccion(normalized.fraccion)

    if (editTicket) {
      try {
        setIsLoading(true)
        const { error } = await supabase.rpc('update_ticket_details', {
          p_ticket_id: editTicket.id,
          p_number: normalized.number,
          p_serie: normalized.serie || '001',
          p_fraccion: normalized.fraccion || '01',
          p_draw_type: drawType,
          p_draw_name: drawName,
          p_draw_date: drawDate,
          p_decimo_count: normalizeDecimoCount(decimoCount),
        })
        if (error) throw error
        onUpdated?.(editTicket.id)
        onClose()
      } catch (err: unknown) {
        console.error('Error al editar décimo:', err)
        const message = (err as { message?: unknown } | null)?.message
        setErrorMsg(typeof message === 'string' && message ? message : 'No se pudo guardar el décimo.')
      } finally {
        setIsLoading(false)
      }
      return
    }

    try {
      setIsLoading(true)

      const { data, error } = await supabase.rpc('create_ticket', {
        p_number: normalized.number,
        p_serie: normalized.serie || '001',
        p_fraccion: normalized.fraccion || '01',
        p_draw_type: drawType,
        p_draw_name: drawName,
        p_draw_date: drawDate,
        p_ticket_price: FIXED_TICKET_PRICE_EUROS,
        p_barcode_raw: barcodeRaw || undefined,
        p_template_id: selectedTemplateId || undefined,
        p_origin: origin,
        p_decimo_count: normalizeDecimoCount(decimoCount),
      })

      if (error) throw error

      // Extraer UUID con máxima robustez (manejar string UUID directo, u objeto { id, ticket_id, ... })
      let createdTicketId: string | null = null
      if (typeof data === 'string' && data.trim().length > 0) {
        createdTicketId = data.trim()
      } else if (data && typeof data === 'object') {
        const obj = data as Record<string, unknown>
        const val = obj.id || obj.ticket_id || obj.ticketId
        if (typeof val === 'string' && val.trim().length > 0) {
          createdTicketId = val.trim()
        }
      }

      if (createdTicketId) {
        onCreated(createdTicketId, normalized.number)
        onClose()
      } else {
        throw new Error('No se recibió el identificador único del décimo creado en el sistema.')
      }
    } catch (err: unknown) {
      console.error('Error al registrar décimo:', err)
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al registrar el décimo en el sistema.'
      )
    } finally {
      setIsLoading(false)
    }
  }

  if (!isOpen) return null

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div
          className="w-full max-w-md rounded-[22px] bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90dvh]"
          role="dialog"
          aria-modal="true"
        >
          {/* Cabecera del modal (shrink-0) */}
          <div className="flex items-center justify-between p-5 border-b border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-[#F5F5F7]/60 dark:bg-[#2C2C2E]/60 shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#3A5245] text-white shadow-sm">
                <DecimoIcon className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {isEditMode ? 'Editar décimo' : 'Registrar Décimo'}
                </h3>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Selector de modo: Escáner vs Manual (shrink-0); no aparece al editar */}
          {!isEditMode && (
          <div className="p-4 pb-2 shrink-0 border-b border-[#1D1D1F]/5 dark:border-[#F5F5F7]/5 bg-white dark:bg-[#1D1D1F]">
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  if (onRequestScanner) {
                    onClose()
                    onRequestScanner()
                  } else {
                    setTab('scan')
                    setIsScannerOpen(true)
                  }
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl transition cursor-pointer ${
                  tab === 'scan'
                    ? 'bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                    : 'text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Escanear Código</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('manual')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl transition cursor-pointer ${
                  tab === 'manual'
                    ? 'bg-white dark:bg-[#1D1D1F] text-[#1D1D1F] dark:text-[#F5F5F7] shadow-sm'
                    : 'text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Datos Manuales</span>
              </button>
            </div>
          </div>
          )}

          {/* Formulario con scroll en campos y botón fijo abajo */}
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto overscroll-contain p-5 pt-3 space-y-4">
              {scanSuccessBanner && (
                <div className="flex items-center gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{scanSuccessBanner}</span>
                </div>
              )}

              {errorMsg && (
                <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span>{errorMsg}</span>
                </div>
              )}

            {/* Número del Décimo (5 cifras) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">
                Número del décimo <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  required
                  maxLength={5}
                  placeholder="05234"
                  value={number}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setNumber(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  onBlur={() => setNumber((prev) => normalizeTicketField(prev, 5))}
                  className="w-full text-center tracking-widest text-2xl font-bold tabular-nums py-2.5 px-4 rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 dark:bg-[#2C2C2E] focus:bg-white dark:focus:bg-[#2C2C2E] focus:outline-none focus:ring-2 focus:ring-[#C5A880]/40 focus:border-[#C5A880] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 shadow-sm transition"
                />
              </div>
              <p className="text-[10px] text-gray-400 dark:text-gray-500 text-center">
                Hasta 5 dígitos; se completa con ceros a la izquierda (ej. 05234)
              </p>
            </div>

            {/* Selector de Sorteo (Exclusivo Navidad y El Niño) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">Tipo de Sorteo</label>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { id: 'NAVIDAD', label: 'Navidad' },
                  { id: 'EL_NINO', label: 'El Niño' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleDrawTypeChange(item.id as 'NAVIDAD' | 'EL_NINO')}
                    className={`flex items-center justify-center gap-2 py-3 px-4 rounded-xl border text-xs font-semibold transition text-center cursor-pointer ${
                      drawType === item.id
                        ? 'border-[#C5A880] bg-[#C5A880]/20 text-[#1D1D1F] dark:text-[#F5F5F7] font-bold shadow-xs'
                        : 'border-gray-200 dark:border-white/15 hover:border-gray-300 dark:hover:border-white/30 text-gray-600 dark:text-[#F5F5F7]/75 bg-white dark:bg-[#2C2C2E]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Serie y Fracción */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">Serie</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400 dark:text-gray-500">
                    <Layers className="h-3.5 w-3.5" />
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={3}
                    placeholder="001"
                    value={serie}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setSerie(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    onBlur={() => setSerie((prev) => normalizeTicketField(prev, 3))}
                    className="w-full pl-8 pr-3 py-2 text-xs tabular-nums rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 dark:bg-[#2C2C2E] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-[#2C2C2E] focus:outline-none focus:ring-2 focus:ring-[#C5A880]/40 focus:border-[#C5A880] transition"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">Fracción</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={2}
                  placeholder="01"
                  value={fraccion}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => setFraccion(e.target.value.replace(/\D/g, '').slice(0, 2))}
                  onBlur={() => setFraccion((prev) => normalizeTicketField(prev, 2))}
                  className="w-full px-3 py-2 text-xs tabular-nums rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 dark:bg-[#2C2C2E] text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:bg-white dark:focus:bg-[#2C2C2E] focus:outline-none focus:ring-2 focus:ring-[#C5A880]/40 focus:border-[#C5A880] transition"
                />
              </div>
            </div>

            {/* Fecha e Importe */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">Fecha del Sorteo</label>
                <div className="relative w-full px-3 py-2 text-xs rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 dark:bg-[#2C2C2E] focus-within:bg-white dark:focus-within:bg-[#2C2C2E] focus-within:ring-2 focus-within:ring-[#C5A880]/40 focus-within:border-[#C5A880] text-gray-900 dark:text-white flex items-center justify-between transition">
                  <span className="tabular-nums font-medium">
                    {formatDrawDateDisplay(drawType, selectedYear)}
                  </span>
                  <Calendar className="h-3.5 w-3.5 text-gray-500 dark:text-gray-400 shrink-0 pointer-events-none" />
                  <select
                    aria-label="Año del sorteo"
                    value={selectedYear}
                    onChange={(e) => {
                      setSelectedYear(Number(e.target.value))
                      setHasManualYearSelection(true)
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer bg-white dark:bg-[#1D1D1F] text-gray-900 dark:text-white"
                  >
                    {selectableYears.map((yearOption) => (
                      <option key={yearOption} value={yearOption}>
                        {yearOption}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">Precio (€)</label>
                <input
                  type="text"
                  readOnly
                  disabled
                  value={FIXED_TICKET_PRICE_LABEL}
                  aria-label="Precio oficial fijo por décimo"
                  className="w-full px-3 py-2 text-xs tabular-nums rounded-xl border border-gray-200 dark:border-white/15 bg-gray-100 dark:bg-[#2C2C2E]/80 text-gray-700 dark:text-white/80 cursor-not-allowed"
                />
                <p className="text-[10px] text-gray-400 dark:text-gray-500">
                  Importe oficial fijo por décimo
                </p>
              </div>
            </div>
            {/* Décimos del mismo número (1-10): selector a la izquierda, texto alineado a su lado */}
            <div className="flex items-center gap-3">
              <div
                role="group"
                aria-labelledby="decimo-count-label"
                className="shrink-0 flex items-center gap-2 rounded-xl border border-gray-200 dark:border-white/15 bg-gray-50 dark:bg-[#2C2C2E] p-1"
              >
                <button
                  type="button"
                  aria-label="Un décimo menos"
                  disabled={decimoCount <= 1 || isLoading}
                  onClick={() => setDecimoCount((n) => normalizeDecimoCount(n - 1))}
                  className="p-1.5 rounded-lg text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span aria-live="polite" className="w-6 text-center text-sm font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {decimoCount}
                </span>
                <button
                  type="button"
                  aria-label="Un décimo más"
                  disabled={decimoCount >= MAX_DECIMOS_PER_TICKET || isLoading}
                  onClick={() => setDecimoCount((n) => normalizeDecimoCount(n + 1))}
                  className="p-1.5 rounded-lg text-[#1D1D1F] dark:text-[#F5F5F7] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-w-0 space-y-0.5">
                <label id="decimo-count-label" className="block text-xs font-semibold text-gray-700 dark:text-[#F5F5F7]">
                  Décimos de este número
                </label>
                <p className="text-[10px] leading-snug text-gray-400 dark:text-gray-500">
                  {decimoCount > 1
                    ? `Se guardan juntos: importe total ${(FIXED_TICKET_PRICE_EUROS * decimoCount).toLocaleString('es-ES', { minimumFractionDigits: 2 })} € y premio por ${decimoCount}.${isEditMode ? '' : ' Podrás cambiarlo mientras nadie acepte una participación.'}`
                    : 'Si tienes varios del mismo número, indícalo aquí (hasta 10).'}
                </p>
              </div>
            </div>
          </div>

          {/* Botón de acción fijo abajo (shrink-0) */}
          <div className="shrink-0 border-t border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#1D1D1F] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="submit"
                disabled={isLoading || number.replace(/\D/g, '').length === 0}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#C5A880] hover:bg-[#B8996E] text-[#1D1D1F] text-xs font-semibold shadow-sm active:scale-98 transition disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{isEditMode ? 'Guardando cambios...' : 'Registrando décimo...'}</span>
                  </>
                ) : (
                  <span>{isEditMode ? 'Guardar cambios' : 'Guardar'}</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Modal del escáner activo */}
      <LazyBarcodeScannerModal
        isOpen={isScannerOpen}
        mode="TICKET_BARCODE"
        onClose={() => {
          setIsScannerOpen(false)
          setTab('manual')
        }}
        onScanSuccess={handleBarcodeScanned}
      />
    </>
  )
}
