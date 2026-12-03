import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { evaluateHistoricalDraw } from "./historicalDraws.ts"
import { normalizeDecimoCount, totalPrizeCents } from "./decimoCount.ts"
import { buildElPaisUrl, ELPAIS_FETCH_TIMEOUT_MS, parseElPaisFeed } from "./elpaisFeed.ts"
import {
  FALLBACK_BASE_URL,
  FALLBACK_FETCH_TIMEOUT_MS,
  FALLBACK_REFRESH_MS,
  FALLBACK_SOURCE,
  drawYearOf,
  fallbackFiles,
  fallbackPrizeCents,
  isElPaisGraceOver,
  parseFallbackList,
  parseFallbackStatus,
} from "./fallbackFeed.ts"

// Encabezados CORS
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface CacheEntry {
  prizeAmountCents: number
  checkSource: string
  listStatus: string
  expiresAt: number
}

// Caché en memoria de la Edge Function
const cache = new Map<string, CacheEntry>()

function formatDrawDateShort(dateStr: string): string {
  if (!dateStr || !dateStr.includes('-')) return dateStr || ''
  const [y, m, d] = dateStr.split('-')
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`
}

function getDrawStartTimestamp(drawDate: string, drawType?: string): Date {
  const isElNino = drawType === 'EL_NINO' || drawDate.includes('-01-06')
  const hour = isElNino ? 12 : drawType === 'NAVIDAD' || drawDate.includes('-12-22') ? 9 : 13
  const hourStr = String(hour).padStart(2, '0')
  return new Date(`${drawDate}T${hourStr}:00:00+01:00`)
}

Deno.serve(async (req: Request) => {
  // Manejo de preflight CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Falta cabecera Authorization' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const {
      ticketId,
      number,
      drawType,
      drawDate,
      forceRefresh,
      simulatedPrizePerDecimo,
      simulatedPrizeCents,
      isSimulation,
      resetSimulation,
    } = await req.json()

    if (!ticketId) {
      return new Response(
        JSON.stringify({ error: 'ticketId es requerido' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    })

    // Validar usuario autenticado
    const {
      data: { user },
      error: userErr,
    } = await supabase.auth.getUser()

    if (userErr || !user) {
      return new Response(
        JSON.stringify({ error: 'Usuario no autenticado o sesión expirada' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Cliente con service_role SOLO para registrar el resultado: la RPC
    // record_ticket_prize_check(..., p_checked_by) no es ejecutable por usuarios,
    // así que el importe del premio únicamente puede fijarlo esta función.
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey)

    // 1. Obtener la verdad canónica del décimo en PostgreSQL
    const { data: ticketRow, error: ticketFetchErr } = await supabase
      .from('tickets')
      .select('id, number, draw_date, draw_type, status, owner_id, decimo_count')
      .eq('id', ticketId)
      .single()

    if (ticketFetchErr || !ticketRow) {
      return new Response(
        JSON.stringify({ error: 'Décimo no encontrado en la base de datos' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const effectiveDrawDate = ticketRow.draw_date || drawDate || new Date().toISOString().split('T')[0]
    const effectiveDrawType = ticketRow.draw_type || drawType || 'NAVIDAD'
    const ticketNumber = ticketRow.number || number
    const cleanNumber = String(ticketNumber || '00000').trim().padStart(5, '0')
    const cacheKey = `${effectiveDrawDate}:${effectiveDrawType}:${cleanNumber}`
    // Varios décimos del mismo número (v1.20.0): las fuentes dan el premio por décimo
    // y se registra el total. La caché guarda siempre el importe por décimo.
    const decimoCount = normalizeDecimoCount(ticketRow.decimo_count)

    // -------------------------------------------------------------------------
    // NIVEL 1 — Simulación controlada (prioridad máxima)
    // -------------------------------------------------------------------------
    if (resetSimulation === true) {
      if (ticketRow.owner_id !== user.id) {
        return new Response(
          JSON.stringify({ error: 'Solo el propietario del décimo puede restablecer la simulación' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const { data: resetData, error: resetErr } = await supabase.rpc(
        'reset_ticket_prize_simulation',
        { p_ticket_id: ticketId }
      )

      if (resetErr) {
        console.error('[check-prizes] Error en reset_ticket_prize_simulation:', resetErr)
        return new Response(
          JSON.stringify({ error: resetErr.message || 'Error al restablecer simulación en base de datos' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      cache.delete(cacheKey)

      return new Response(
        JSON.stringify({
          ok: true,
          success: true,
          simulated: true,
          reset: true,
          prizeAmountCents: 0,
          formattedPrize: '0,00 €',
          message: 'Simulación de premio restablecida correctamente',
          drawDate: effectiveDrawDate,
          recordData: resetData,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const hasSimulatedPerDecimo =
      typeof simulatedPrizePerDecimo === 'number' &&
      Number.isFinite(simulatedPrizePerDecimo) &&
      simulatedPrizePerDecimo > 0
    const hasSimulatedCents =
      typeof simulatedPrizeCents === 'number' &&
      Number.isFinite(simulatedPrizeCents) &&
      simulatedPrizeCents > 0
    const isSimulationRequest =
      isSimulation === true || hasSimulatedPerDecimo || hasSimulatedCents

    if (isSimulationRequest) {
      if (ticketRow.owner_id !== user.id) {
        return new Response(
          JSON.stringify({ error: 'Solo el propietario del décimo puede simular premios' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const simulatedPerDecimoCents = hasSimulatedCents
        ? Math.round(simulatedPrizeCents)
        : Math.round(Number(simulatedPrizePerDecimo || 0) * 100)
      const prizeAmountCents = totalPrizeCents(simulatedPerDecimoCents, decimoCount)

      if (!Number.isFinite(prizeAmountCents) || prizeAmountCents <= 0) {
        return new Response(
          JSON.stringify({ error: 'El importe de premio simulado debe ser mayor que 0' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const { data: recordData, error: rpcError } = await supabaseAdmin.rpc(
        'record_ticket_prize_check',
        {
          p_ticket_id: ticketId,
          p_prize_amount_cents: prizeAmountCents,
          p_check_source: 'simulacion',
          p_list_status: 'final',
          p_checked_by: user.id,
        }
      )

      if (rpcError) {
        console.error('[check-prizes] Error registrando premio simulado en RPC:', rpcError)
        return new Response(
          JSON.stringify({ error: rpcError.message || 'Error registrando simulación en BD' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const formattedPrize = (prizeAmountCents / 100).toLocaleString('es-ES', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + ' €'

      try {
        cache.delete(cacheKey)
      } catch (cacheErr) {
        console.warn('[check-prizes] Aviso no bloqueante limpiando caché tras simulación:', cacheErr)
      }

      return new Response(
        JSON.stringify({
          ok: true,
          success: true,
          simulated: true,
          prizeAmountCents,
          formattedPrize,
          checkSource: 'simulacion',
          listStatus: 'final',
          checkedAt: new Date().toISOString(),
          drawDate: effectiveDrawDate,
          recordData,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // -------------------------------------------------------------------------
    // NIVEL 2 — Histórico Oficial Integrado (2020–2025)
    // -------------------------------------------------------------------------
    const histResult = evaluateHistoricalDraw(effectiveDrawDate, effectiveDrawType, cleanNumber)
    if (histResult.found) {
      const prizePerDecimoCents = histResult.prizePerDecimoCents
      const prizeAmountCents = totalPrizeCents(prizePerDecimoCents, decimoCount)
      const checkSource = 'historico_oficial'
      const listStatus = 'final'

      // Registrar resultado oficial en BD vía record_ticket_prize_check
      const { data: recordData, error: rpcError } = await supabaseAdmin.rpc(
        'record_ticket_prize_check',
        {
          p_ticket_id: ticketId,
          p_prize_amount_cents: prizeAmountCents,
          p_check_source: checkSource,
          p_list_status: listStatus,
          p_checked_by: user.id,
        }
      )

      if (rpcError) {
        console.error('[check-prizes] Error registrando escrutinio histórico en RPC:', rpcError)
        return new Response(
          JSON.stringify({ error: rpcError.message || 'Error registrando comprobación en BD' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const formattedPrize = (prizeAmountCents / 100).toLocaleString('es-ES', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }) + ' €'

      cache.set(cacheKey, {
        prizeAmountCents: prizePerDecimoCents,
        checkSource,
        listStatus,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      })

      return new Response(
        JSON.stringify({
          ok: true,
          success: true,
          prizeAmountCents,
          formattedPrize,
          prizeCategory: histResult.prizeCategory,
          checkSource,
          listStatus,
          checkedAt: new Date().toISOString(),
          drawDate: effectiveDrawDate,
          recordData,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // -------------------------------------------------------------------------
    // NIVEL 3 — Sorteos Futuros y en Vivo (2026+)
    // -------------------------------------------------------------------------
    if (!ticketNumber) {
      return new Response(
        JSON.stringify({ error: 'number es requerido para comprobación oficial' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const [yStr] = effectiveDrawDate.split('-')
    const drawYear = parseInt(yStr, 10)
    const formattedDrawDate = formatDrawDateShort(effectiveDrawDate)
    const drawStart = getDrawStartTimestamp(effectiveDrawDate, effectiveDrawType)

    // Obtener fecha actual en Madrid (Europe/Madrid)
    const now = new Date()
    const madridParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Madrid',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)

    const curY = parseInt(madridParts.find((p) => p.type === 'year')?.value || String(now.getFullYear()), 10)
    const curM = madridParts.find((p) => p.type === 'month')?.value || String(now.getMonth() + 1).padStart(2, '0')
    const curD = madridParts.find((p) => p.type === 'day')?.value || String(now.getDate()).padStart(2, '0')
    const todayStr = `${curY}-${curM}-${curD}`

    // Validación defensiva: sorteo futuro
    const isFuture = effectiveDrawDate > todayStr || (effectiveDrawDate === todayStr && now.getTime() < drawStart.getTime())
    if (isFuture) {
      return new Response(
        JSON.stringify({
          ok: false,
          code: 'DRAW_NOT_HELD_YET',
          message: `Este sorteo se celebrará el ${formattedDrawDate}. Aún no hay resultados oficiales.`,
          drawDate: effectiveDrawDate,
          drawStart: drawStart.toISOString(),
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const jsonResponse = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })

    // Registra el resultado en ESTE décimo (avisos incluidos) y responde. Se llama también
    // cuando el resultado sale de la caché: la caché solo evita repetir la consulta externa,
    // nunca el registro (otro usuario puede tener un décimo con el mismo número).
    const recordAndRespond = async (
      prizePerDecimoCents: number,
      checkSource: string,
      listStatus: string
    ) => {
      const prizeAmountCents = totalPrizeCents(prizePerDecimoCents, decimoCount)
      const { data: recordData, error: rpcError } = await supabaseAdmin.rpc(
        'record_ticket_prize_check',
        {
          p_ticket_id: ticketId,
          p_prize_amount_cents: prizeAmountCents,
          p_check_source: checkSource,
          p_list_status: listStatus,
          p_checked_by: user.id,
        }
      )
      if (rpcError) {
        console.error('[check-prizes] Error registrando comprobación en RPC:', rpcError)
        return jsonResponse({ error: rpcError.message || 'Error registrando comprobación en BD' }, 500)
      }
      return jsonResponse({
        ok: true,
        success: true,
        prizeAmountCents,
        formattedPrize:
          (prizeAmountCents / 100).toLocaleString('es-ES', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }) + ' €',
        checkSource,
        listStatus,
        checkedAt: new Date().toISOString(),
        drawDate: effectiveDrawDate,
        recordData,
      })
    }

    // Caché de la consulta externa (por sorteo y número)
    const cached = cache.get(cacheKey)
    if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
      return await recordAndRespond(cached.prizeAmountCents, cached.checkSource, cached.listStatus)
    }

    // Todas las fuentes automáticas han fallado: la app ofrece comprobarlo en RTVE / El Mundo
    const sourcesUnavailable = (detail: string) => {
      console.error('[check-prizes] Sin fuente disponible:', detail)
      return jsonResponse({
        ok: false,
        code: 'SOURCES_UNAVAILABLE',
        message:
          'No hemos podido obtener los resultados de ninguna de nuestras fuentes. Puedes comprobar el décimo en RTVE o El Mundo y volver a intentarlo más tarde.',
        drawDate: effectiveDrawDate,
      })
    }

    const drawInProgress = (message?: string) =>
      jsonResponse({
        ok: false,
        code: 'DRAW_IN_PROGRESS',
        message: message || 'El sorteo está en curso o aún no hay resultados oficiales publicados.',
        drawDate: effectiveDrawDate,
      })

    // Fuente de respaldo (RTVE vía NumerosLoteriaNavidad), guardada en draw_results.
    // Devuelve el listado si está disponible, o el motivo por el que no lo está.
    type FallbackOutcome =
      | { kind: 'ready'; prizes: Record<string, number>; status: number }
      | { kind: 'pending' }
      | { kind: 'failed'; reason: string }
    const loadFallback = async (): Promise<FallbackOutcome> => {
      const expectedYear = drawYearOf(effectiveDrawDate)
      const { data: stored } = await supabaseAdmin
        .from('draw_results')
        .select('prizes, source_status, fetched_at')
        .eq('draw_date', effectiveDrawDate)
        .eq('draw_type', effectiveDrawType)
        .eq('source', FALLBACK_SOURCE)
        .maybeSingle()

      const storedFresh =
        stored && Date.now() - new Date(stored.fetched_at).getTime() < FALLBACK_REFRESH_MS
      // Listado verificado (4) o sorteo de días anteriores: el guardado es definitivo
      const storedFinal = stored && (stored.source_status >= 4 || effectiveDrawDate < todayStr)
      if (stored && (storedFresh || storedFinal)) {
        return { kind: 'ready', prizes: stored.prizes as Record<string, number>, status: stored.source_status }
      }

      try {
        const files = fallbackFiles(effectiveDrawType, effectiveDrawDate)
        const fetchJson = async (file: string) => {
          const res = await fetch(`${FALLBACK_BASE_URL}${file}`, {
            headers: { 'User-Agent': 'MisDecimos (+https://www.misdecimos.es)' },
            signal: AbortSignal.timeout(FALLBACK_FETCH_TIMEOUT_MS),
          })
          if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
          return { json: await res.json(), lastModified: res.headers.get('last-modified') }
        }

        const statusDoc = await fetchJson(files.status)
        const status = parseFallbackStatus(statusDoc.json, expectedYear)
        if (status.kind === 'unavailable') {
          return stored
            ? { kind: 'ready', prizes: stored.prizes as Record<string, number>, status: stored.source_status }
            : { kind: 'failed', reason: status.reason }
        }
        if (status.kind !== 'ready') return { kind: 'pending' }

        const listDoc = await fetchJson(files.list)
        const list = parseFallbackList(listDoc.json, expectedYear)
        if (!list.ok) {
          return stored
            ? { kind: 'ready', prizes: stored.prizes as Record<string, number>, status: stored.source_status }
            : { kind: 'failed', reason: list.reason }
        }

        const lastModified = listDoc.lastModified ? new Date(listDoc.lastModified) : null
        const { error: upsertErr } = await supabaseAdmin.from('draw_results').upsert({
          draw_date: effectiveDrawDate,
          draw_type: effectiveDrawType,
          source: FALLBACK_SOURCE,
          draw_year: expectedYear,
          source_status: Math.max(list.status, status.status),
          prizes: list.prizes,
          prize_count: Object.keys(list.prizes).length,
          fetched_at: new Date().toISOString(),
          source_updated_at:
            lastModified && !Number.isNaN(lastModified.getTime()) ? lastModified.toISOString() : null,
        })
        if (upsertErr) console.error('[check-prizes] No se pudo guardar draw_results:', upsertErr)
        return { kind: 'ready', prizes: list.prizes, status: list.status }
      } catch (err) {
        console.error('[check-prizes] Error en la fuente de respaldo:', err)
        return stored
          ? { kind: 'ready', prizes: stored.prizes as Record<string, number>, status: stored.source_status }
          : { kind: 'failed', reason: err instanceof Error ? err.message : 'error desconocido' }
      }
    }

    // El País no ha dado resultados: se intenta el respaldo. Si tampoco hay datos y ya
    // pasó el margen de gracia (o es otro día), se ofrece la comprobación externa.
    const useFallback = async (elpaisProblem: string) => {
      const graceOver = effectiveDrawDate < todayStr || isElPaisGraceOver(now, drawStart)
      const fallback = await loadFallback()
      if (fallback.kind === 'ready') {
        console.warn(`[check-prizes] Resultado desde la fuente de respaldo (${elpaisProblem})`)
        return await recordAndRespond(
          fallbackPrizeCents(fallback.prizes, cleanNumber),
          FALLBACK_SOURCE,
          'provisional'
        )
      }
      if (fallback.kind === 'pending') {
        // La fuente de respaldo funciona y el sorteo sigue en marcha
        return drawInProgress()
      }
      if (!graceOver) return drawInProgress()
      return sourcesUnavailable(`El País: ${elpaisProblem}; respaldo: ${fallback.reason}`)
    }

    // Consulta en vivo (sorteos 2026+ ya iniciados)
    if (drawYear >= 2026) {
      let feed: ReturnType<typeof parseElPaisFeed>
      try {
        const res = await fetch(buildElPaisUrl(cleanNumber, effectiveDrawType, effectiveDrawDate), {
          headers: { 'User-Agent': 'MisDecimos (+https://www.misdecimos.es)' },
          signal: AbortSignal.timeout(ELPAIS_FETCH_TIMEOUT_MS),
        })
        if (!res.ok) {
          return await useFallback(`HTTP ${res.status}`)
        }
        feed = parseElPaisFeed(await res.text(), cleanNumber)
      } catch (err) {
        return await useFallback(err instanceof Error ? err.message : 'sin respuesta')
      }

      if (feed.kind === 'invalid') {
        return await useFallback(`respuesta no válida (${feed.reason})`)
      }

      if (feed.kind === 'in_progress') {
        return drawInProgress(
          feed.partialPrizeCents > 0
            ? `El sorteo está en curso. De momento este número lleva ${(feed.partialPrizeCents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € por décimo; el resultado se registrará al terminar el sorteo.`
            : undefined
        )
      }

      if (feed.kind === 'no_results') {
        // Recién empezado el sorteo es normal que El País aún no tenga datos
        const isToday = effectiveDrawDate === todayStr
        if (isToday && !isElPaisGraceOver(now, drawStart)) return drawInProgress()
        return await useFallback('sin resultados')
      }

      const ttl = feed.listStatus === 'final' ? 24 * 60 * 60 * 1000 : 5 * 60 * 1000
      cache.set(cacheKey, {
        prizeAmountCents: feed.prizeAmountCents,
        checkSource: 'elpais',
        listStatus: feed.listStatus,
        expiresAt: Date.now() + ttl,
      })
      return await recordAndRespond(feed.prizeAmountCents, 'elpais', feed.listStatus)
    }

    // Sorteos anteriores a 2026 que no están en el histórico embebido
    return jsonResponse({
      ok: false,
      code: 'HISTORICAL_UNAVAILABLE',
      message: `No hay resultados históricos disponibles en el proveedor oficial para el sorteo del ${formattedDrawDate}.`,
      drawDate: effectiveDrawDate,
    })
  } catch (err: unknown) {
    console.error('Error inesperado en check-prizes:', err)
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Error interno en Edge Function' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
