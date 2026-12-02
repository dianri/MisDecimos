import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"
import { evaluateHistoricalDraw } from "./historicalDraws.ts"
import { buildElPaisUrl, ELPAIS_FETCH_TIMEOUT_MS, parseElPaisFeed } from "./elpaisFeed.ts"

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
      .select('id, number, draw_date, draw_type, status, owner_id')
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

      const prizeAmountCents = hasSimulatedCents
        ? Math.round(simulatedPrizeCents)
        : Math.round(Number(simulatedPrizePerDecimo || 0) * 100)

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
      const prizeAmountCents = histResult.prizePerDecimoCents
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
        prizeAmountCents,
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
      prizeAmountCents: number,
      checkSource: string,
      listStatus: string
    ) => {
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

    const providerUnavailable = () =>
      jsonResponse({
        ok: false,
        code: 'PROVIDER_UNAVAILABLE',
        message:
          'El servicio de resultados no responde en este momento. Inténtalo de nuevo en unos minutos.',
        drawDate: effectiveDrawDate,
      })

    // Caché de la consulta externa (por sorteo y número)
    const cached = cache.get(cacheKey)
    if (!forceRefresh && cached && Date.now() < cached.expiresAt) {
      return await recordAndRespond(cached.prizeAmountCents, cached.checkSource, cached.listStatus)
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
          console.error('[check-prizes] API de El País respondió HTTP', res.status)
          return providerUnavailable()
        }
        feed = parseElPaisFeed(await res.text(), cleanNumber)
      } catch (err) {
        console.error('[check-prizes] Error consultando la API de El País:', err)
        return providerUnavailable()
      }

      if (feed.kind === 'invalid') {
        console.error('[check-prizes] Respuesta no válida de El País:', feed.reason)
        return providerUnavailable()
      }

      if (feed.kind === 'no_results' || feed.kind === 'in_progress') {
        const isToday = effectiveDrawDate === todayStr
        if (feed.kind === 'in_progress' || isToday) {
          return jsonResponse({
            ok: false,
            code: 'DRAW_IN_PROGRESS',
            message:
              feed.kind === 'in_progress' && feed.partialPrizeCents > 0
                ? `El sorteo está en curso. De momento este número lleva ${(feed.partialPrizeCents / 100).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € por décimo; el resultado se registrará al terminar el sorteo.`
                : 'El sorteo está en curso o aún no hay resultados oficiales publicados.',
            drawDate: effectiveDrawDate,
          })
        }
        return jsonResponse({
          ok: false,
          code: 'RESULTS_UNAVAILABLE',
          message: `No hay resultados disponibles en el proveedor oficial para el sorteo del ${formattedDrawDate}.`,
          drawDate: effectiveDrawDate,
        })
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
