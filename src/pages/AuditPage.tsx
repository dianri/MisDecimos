import React, { useEffect, useState, useMemo } from 'react'
import { supabase } from '../lib/supabase'
import type { Database } from '../types/database.types'
import {
  ShieldCheck,
  Search,
  ChevronDown,
  ChevronUp,
  Ticket,
  Lock,
  PieChart,
  Trophy,
  UserPlus,
  AlertTriangle,
  BadgeCheck,
  Clock,
  Loader2,
  RefreshCw,
  X,
  ExternalLink,
  ShieldAlert,
  Send,
  CheckCheck,
  Trash2,
  ArrowLeft,
  Camera,
  PenTool,
  Edit3,
} from 'lucide-react'
import {
  filterAuditEvents,
  getAuditMetadataRecord,
  resolveAuditEventMeta,
  resolveAuditTicketInfo,
  type AuditCategory,
  type AuditIconName,
} from '../lib/auditHelper'

type AuditEventRow = Database['public']['Tables']['audit_events']['Row'] & {
  actor?: {
    display_name: string | null
    email: string | null
    avatar_url: string | null
  } | null
  target?: {
    display_name: string | null
    email: string | null
  } | null
  ticket?: {
    id: string
    number: string
    draw_name: string
    draw_date: string
    status: string
    prize_amount_cents: number
  } | null
}

export interface AuditPageProps {
  onSelectTicket?: (ticketId: string) => void
  onBack?: () => void
}

const ICON_COMPONENTS: Record<AuditIconName, React.ElementType> = {
  ticket: Ticket,
  trash: Trash2,
  edit: Edit3,
  'user-plus': UserPlus,
  'pie-chart': PieChart,
  send: Send,
  'badge-check': BadgeCheck,
  x: X,
  alert: AlertTriangle,
  'check-check': CheckCheck,
  'shield-alert': ShieldAlert,
  'shield-check': ShieldCheck,
  camera: Camera,
  pen: PenTool,
  trophy: Trophy,
  clock: Clock,
}

export const AuditPage: React.FC<AuditPageProps> = ({ onSelectTicket, onBack }) => {
  const [events, setEvents] = useState<AuditEventRow[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<AuditCategory>('all')
  const [showGuarantees, setShowGuarantees] = useState(false)

  const loadAuditEvents = async () => {
    try {
      setIsRefreshing(true)
      const { data, error } = await supabase
        .from('audit_events')
        .select(`
          *,
          actor:profiles!audit_events_actor_id_fkey(display_name, email, avatar_url),
          target:profiles!audit_events_target_user_id_fkey(display_name, email),
          ticket:tickets!audit_events_ticket_id_fkey(id, number, draw_name, draw_date, status, prize_amount_cents)
        `)
        .order('created_at', { ascending: false })
        .limit(100)

      if (error) throw error
      setEvents((data as unknown as AuditEventRow[]) || [])
    } catch (err) {
      console.error('Error cargando eventos de auditoría global:', err)
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }

  useEffect(() => {
    loadAuditEvents()

    const channel = supabase
      .channel('global-audit-page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'audit_events' }, () => {
        loadAuditEvents()
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  // Filtrado reactivo en memoria
  const filteredEvents = useMemo(
    () =>
      filterAuditEvents(events, {
        category: selectedCategory,
        query: searchQuery,
      }),
    [events, searchQuery, selectedCategory]
  )

  const formatFullDate = (isoString: string) => {
    const d = new Date(isoString)
    return d.toLocaleString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }

  return (
    <div className="space-y-5 pb-16 max-w-xl mx-auto">
      {/* Botón de retorno a Perfil cuando se accede desde allí */}
      {onBack && (
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-black/[0.04] transition active:scale-95 cursor-pointer -ml-1"
          >
            <ArrowLeft className="h-4 w-4 text-gray-500" />
            <span>Volver a Perfil</span>
          </button>
        </div>
      )}

      {/* 1. Cabecera y Sello de Garantía */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1D1D1F] dark:text-[#F5F5F7] tracking-tight">
            Centro de Auditoría y Trazabilidad
          </h2>
          <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
            Registro inmutable de operaciones y custodia compartida
          </p>
        </div>

        <button
          type="button"
          onClick={loadAuditEvents}
          disabled={isRefreshing}
          className="p-2 rounded-2xl bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] hover:opacity-80 active:scale-95 transition shadow-xs cursor-pointer"
          title="Actualizar registro"
        >
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? 'animate-spin text-[#C5A880]' : ''}`} />
        </button>
      </div>

      {/* Sello de Garantía Criptográfica */}
      <div className="p-4 rounded-[22px] bg-[#3A5245]/10 dark:bg-[#3A5245]/25 border border-[#3A5245]/30 flex items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#3A5245] text-white flex items-center justify-center shrink-0 shadow-sm">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Garantía de Integridad en PostgreSQL
            </h3>
            <p className="text-[11px] text-[#1D1D1F]/70 dark:text-[#F5F5F7]/70">
              Cada acción queda sellada con hora, autor y trazabilidad inmutable.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowGuarantees(!showGuarantees)}
          className="p-1.5 rounded-xl bg-white dark:bg-[#1D1D1F] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[#1D1D1F] dark:text-[#F5F5F7] text-xs font-bold hover:opacity-80 transition flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <span>{showGuarantees ? 'Ocultar' : '¿Cómo funciona?'}</span>
          {showGuarantees ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* 2. Bloque Desplegable de Garantías del Motor Transaccional */}
      {showGuarantees && (
        <div className="bg-white rounded-3xl border border-gray-200/80 p-5 shadow-xs space-y-4">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-900 border-b border-gray-100 pb-2">
            Las 4 Reglas de Seguridad de Mis Décimos
          </h4>

          <div className="grid grid-cols-1 gap-3 text-xs">
            {/* Regla 1 */}
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200/60 space-y-1">
              <div className="flex items-center gap-2 text-lottery font-bold">
                <Lock className="h-4 w-4 shrink-0" />
                <span>1. Custodia Bloqueada ante Terceros</span>
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed pl-6">
                En cuanto un participante acepta su cuota, el número, fecha y datos del décimo quedan bloqueados de forma permanente y no pueden modificarse ni eliminarse.
              </p>
            </div>

            {/* Regla 2 */}
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200/60 space-y-1">
              <div className="flex items-center gap-2 text-blue-700 font-bold">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>2. Inmutabilidad Bilateral (Cero revocaciones unilaterales)</span>
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed pl-6">
                Ninguna participación puede eliminarse arbitrariamente por el propietario. Para recuperar una cuota aceptada se exige una solicitud de renuncia formal que el cotitular debe aceptar.
              </p>
            </div>

            {/* Regla 3 */}
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200/60 space-y-1">
              <div className="flex items-center gap-2 text-amber-700 font-bold">
                <PieChart className="h-4 w-4 shrink-0" />
                <span>3. Integridad Matemática del 100%</span>
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed pl-6">
                El algoritmo de reparto absorbe los redondeos en el custodio para garantizar cero porcentajes huérfanos. Las invitaciones canceladas o rechazadas retornan íntegramente al propietario.
              </p>
            </div>

            {/* Regla 4 */}
            <div className="p-3 rounded-2xl bg-gray-50 border border-gray-200/60 space-y-1">
              <div className="flex items-center gap-2 text-emerald-700 font-bold">
                <Trophy className="h-4 w-4 shrink-0" />
                <span>4. Liquidación Verificada de Premios</span>
              </div>
              <p className="text-[11px] text-gray-600 leading-relaxed pl-6">
                Un décimo premiado solo transita al estado final LIQUIDADO cuando cada uno de los cotitulares confirma individualmente que ha recibido su parte del premio.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 3. Buscador y Filtros Rápidos */}
      <div className="space-y-2.5">
        <div className="relative">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40">
            <Search className="h-4 w-4" />
          </div>
          <input
            type="text"
            placeholder="Buscar por Nº de décimo, sorteo, usuario o código..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 bg-white dark:bg-[#1D1D1F] text-xs text-[#1D1D1F] dark:text-[#F5F5F7] placeholder-[#1D1D1F]/40 dark:placeholder-[#F5F5F7]/40 focus:outline-none focus:ring-2 focus:ring-[#C5A880]/40 focus:border-[#C5A880] transition shadow-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40 hover:text-[#1D1D1F] dark:hover:text-[#F5F5F7]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Chips de Categorías */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 text-[11px] font-semibold">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'ticket', label: 'Décimos' },
              { id: 'share', label: 'Participaciones' },
              { id: 'legal', label: 'Firmas y Legal' },
              { id: 'prize', label: 'Premios y Cobros' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl border whitespace-nowrap transition active:scale-95 cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-[#C5A880] text-[#1D1D1F] border-[#C5A880] shadow-xs'
                  : 'bg-white dark:bg-[#1D1D1F] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 hover:opacity-80'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4. Feed Cronológico Global de Auditoría */}
      {isLoading ? (
        <div className="flex justify-center items-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-[#C5A880]" />
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-dashed border-[#1D1D1F]/15 dark:border-[#F5F5F7]/15 p-10 text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F]/40 dark:text-[#F5F5F7]/40 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
            Sin registros coincidentes
          </h3>
          <p className="text-xs text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60 max-w-xs mx-auto">
            Prueba a cambiar los filtros o el término de búsqueda.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((evt) => {
            const config = resolveAuditEventMeta(evt.action)
            const Icon = ICON_COMPONENTS[config.iconName] || Clock
            const meta = getAuditMetadataRecord(evt.metadata)
            const ticketInfo = resolveAuditTicketInfo(evt)

            return (
              <div
                key={evt.id}
                className="bg-white dark:bg-[#1D1D1F] rounded-[22px] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 p-4 shadow-xs space-y-2.5 transition"
              >
                {/* Cabecera de la tarjeta: Píldora del décimo + Fecha */}
                <div className="flex items-center justify-between gap-2">
                  {ticketInfo.ticketId ? (
                    <button
                      type="button"
                      onClick={() => onSelectTicket && onSelectTicket(ticketInfo.ticketId!)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[10px] font-bold font-mono transition active:scale-95 cursor-pointer"
                      title="Ver detalles del décimo"
                    >
                      <Ticket className="h-3 w-3 text-[#3A5245] dark:text-[#C5A880]" />
                      <span>
                        Nº {ticketInfo.ticketNumber}
                        {ticketInfo.drawName ? ` · ${ticketInfo.drawName}` : ''}
                      </span>
                      <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                    </button>
                  ) : ticketInfo.ticketNumber ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10 text-[10px] font-bold font-mono">
                      <Ticket className="h-3 w-3 opacity-60" />
                      <span>
                        Nº {ticketInfo.ticketNumber}
                        {ticketInfo.drawName ? ` · ${ticketInfo.drawName}` : ''}
                      </span>
                      {ticketInfo.isDeleted && (
                        <span className="px-1.5 py-0.5 rounded-md bg-red-500/15 text-red-700 dark:text-red-300 text-[9px] font-sans font-semibold">
                          Eliminado
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 font-mono">
                      Boleto general
                    </span>
                  )}

                  <span className="text-[10px] text-[#1D1D1F]/50 dark:text-[#F5F5F7]/50 font-mono">
                    {formatFullDate(evt.created_at)}
                  </span>
                </div>

                {/* Fila del Evento */}
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border ${config.bgClass} ${config.borderClass} ${config.colorClass} shadow-2xs`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {config.title}
                      </span>

                      {evt.percentage !== null && evt.percentage !== undefined && (
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-[#F5F5F7] dark:bg-[#2C2C2E] text-[#1D1D1F] dark:text-[#F5F5F7] border border-[#1D1D1F]/10 dark:border-[#F5F5F7]/10">
                          {evt.percentage}%
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-[#1D1D1F]/60 dark:text-[#F5F5F7]/60">
                      Ejecutado por:{' '}
                      <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {evt.actor?.display_name ||
                          evt.actor?.email ||
                          (typeof meta.actor_name === 'string' && meta.actor_name) ||
                          'Sistema'}
                      </strong>
                    </p>

                    {/* Metadatos adicionales formateados */}
                    {Object.keys(meta).length > 0 && (
                      <div className="text-[10px] text-gray-500 dark:text-gray-400 font-mono bg-gray-50/80 dark:bg-white/5 p-2 rounded-xl mt-1 border border-gray-100 dark:border-white/10 space-y-0.5">
                        {Boolean(meta.verification_code) && (
                          <p>
                            Código verificación:{' '}
                            <strong className="tracking-wider text-gray-800 dark:text-gray-200">
                              {String(meta.verification_code)}
                            </strong>
                          </p>
                        )}
                        {Boolean(meta.prize_amount_cents !== undefined) && (
                          <p>
                            Premio total:{' '}
                            <strong className="text-lottery font-bold">
                              {(Number(meta.prize_amount_cents) / 100).toLocaleString('es-ES', {
                                minimumFractionDigits: 2,
                              })}{' '}
                              €
                            </strong>
                          </p>
                        )}
                        {Boolean(meta.short_code) && (
                          <p>
                            Código:{' '}
                            <strong className="tracking-widest text-gray-800">
                              {String(meta.short_code)}
                            </strong>
                          </p>
                        )}
                        {Boolean(meta.label) && <p>Etiqueta: {String(meta.label)}</p>}
                        {Boolean(meta.check_source) && (
                          <p>Fuente oficial: {String(meta.check_source)}</p>
                        )}
                        {Boolean(meta.parts_count) && (
                          <p>Partes de reparto: {String(meta.parts_count)}</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
