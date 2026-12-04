import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

// Edge Function (verify_jwt: true) de la pantalla /ayuda: dudas y sugerencias de usuarios con sesión.
// - La identidad y el correo de respuesta salen del JWT (auth.getUser), nunca del cuerpo de la petición.
// - Todo el texto se sanea (sin etiquetas ni caracteres de control) y se escapa al montar el HTML.
// - El asunto no admite saltos de línea (evita inyección de cabeceras) y las consultas son parametrizadas.
// - Límite por usuario contado en public.support_messages: 3 por hora y 10 por día.

const ALLOWED_ORIGINS = [
  'https://www.misdecimos.es',
  'https://misdecimos.es',
  'https://dev.misdecimos.es',
]
const CATEGORIES: Record<string, string> = {
  duda: 'Duda',
  sugerencia: 'Sugerencia',
  error: 'Error',
  otro: 'Otro',
}
const SUBJECT_MIN = 3
const SUBJECT_MAX = 100
const MESSAGE_MIN = 10
const MESSAGE_MAX = 2000
const MAX_PER_HOUR = 3
const MAX_PER_DAY = 10

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed =
    origin &&
    (ALLOWED_ORIGINS.includes(origin) ||
      /^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) ||
      /^http:\/\/localhost:\d+$/.test(origin))
  return {
    'Access-Control-Allow-Origin': allowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
}

/** Una línea: sin etiquetas, sin caracteres de control ni saltos de línea. */
function sanitizeLine(input: unknown, maxLength: number): string {
  let s = String(input ?? '')
  s = s.replace(/<[^>]*>?/gm, '').replace(/javascript:/gi, '').replace(/data:/gi, '')
  // deno-lint-ignore no-control-regex
  s = s.replace(/[\x00-\x1F\x7F]/g, ' ').replace(/\s+/g, ' ').trim()
  return s.length > maxLength ? s.substring(0, maxLength).trim() : s
}

/** Texto multilínea: conserva saltos de línea (máx. 2 seguidos) y elimina el resto de caracteres de control. */
function sanitizeMultiline(input: unknown, maxLength: number): string {
  let s = String(input ?? '').replace(/\r\n?/g, '\n')
  s = s.replace(/<[^>]*>?/gm, '').replace(/javascript:/gi, '').replace(/data:/gi, '')
  // deno-lint-ignore no-control-regex
  s = s.replace(/[\x00-\x09\x0B-\x1F\x7F]/g, ' ')
  s = s.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).join('\n')
  s = s.replace(/\n{3,}/g, '\n\n').trim()
  return s.length > maxLength ? s.substring(0, maxLength).trim() : s
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, headers)

  try {
    const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
    if (!token) return json({ error: 'Inicia sesión para enviar tu mensaje.' }, 401, headers)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const { data: userData, error: userErr } = await supabase.auth.getUser(token)
    const user = userData?.user
    if (userErr || !user) return json({ error: 'Inicia sesión para enviar tu mensaje.' }, 401, headers)

    const payload = await req.json().catch(() => null)
    if (!payload || typeof payload !== 'object') {
      return json({ error: 'Solicitud no válida.' }, 400, headers)
    }

    // Campo trampa: los bots lo rellenan; respondemos OK sin hacer nada.
    if (String(payload.website ?? '').trim() !== '') {
      return json({ ok: true }, 200, headers)
    }

    const category = String(payload.category ?? '')
    if (!Object.prototype.hasOwnProperty.call(CATEGORIES, category)) {
      return json({ error: 'Elige un tipo de mensaje.' }, 400, headers)
    }
    const subject = sanitizeLine(payload.subject, SUBJECT_MAX)
    if (subject.length < SUBJECT_MIN) {
      return json({ error: `El asunto debe tener al menos ${SUBJECT_MIN} caracteres.` }, 400, headers)
    }
    const message = sanitizeMultiline(payload.message, MESSAGE_MAX)
    if (message.length < MESSAGE_MIN) {
      return json({ error: `El mensaje debe tener al menos ${MESSAGE_MIN} caracteres.` }, 400, headers)
    }
    const appVersionRaw = sanitizeLine(payload.appVersion, 20)
    const appVersion = /^[0-9A-Za-z.+-]{1,20}$/.test(appVersionRaw) ? appVersionRaw : null
    const userAgent = sanitizeLine(req.headers.get('user-agent'), 300) || null

    // Límite por usuario (3/hora y 10/día)
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data: recent, error: recentErr } = await supabase
      .from('support_messages')
      .select('created_at')
      .eq('user_id', user.id)
      .gte('created_at', dayAgo)
      .order('created_at', { ascending: false })
      .limit(MAX_PER_DAY)
    if (recentErr) throw recentErr
    const hourAgoMs = Date.now() - 60 * 60 * 1000
    const lastHour = (recent ?? []).filter((r) => new Date(r.created_at).getTime() >= hourAgoMs).length
    if (lastHour >= MAX_PER_HOUR || (recent ?? []).length >= MAX_PER_DAY) {
      return json(
        { error: 'Has enviado varios mensajes seguidos. Espera un rato antes de mandar otro; te responderé lo antes posible.' },
        429,
        headers,
      )
    }

    const { error: insertErr } = await supabase.from('support_messages').insert({
      user_id: user.id,
      category,
      subject,
      message,
      app_version: appVersion,
      user_agent: userAgent,
    })
    if (insertErr) throw insertErr

    const resendKey = Deno.env.get('RESEND_API_KEY')
    if (!resendKey) {
      console.error('RESEND_API_KEY no configurada: el mensaje se ha guardado pero no se ha enviado.')
      return json({ ok: true }, 200, headers)
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle()
    const displayName = sanitizeLine(profile?.display_name, 60)
    const email = String(user.email ?? '').trim()
    const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : undefined
    const label = CATEGORIES[category]

    const to = Deno.env.get('SUPPORT_TO') || 'soporte@misdecimos.es'
    const from = Deno.env.get('SUPPORT_FROM') || 'Mis Décimos <noreply@misdecimos.es>'
    const html = `
      <p><strong>${escapeHtml(label)}</strong> enviada desde la app <strong>Mis Décimos</strong>:</p>
      <ul>
        <li><strong>Usuario:</strong> ${escapeHtml(displayName || '(sin nombre)')}</li>
        <li><strong>Correo:</strong> ${escapeHtml(email || '(sin correo)')}</li>
        <li><strong>Versión:</strong> ${escapeHtml(appVersion || '-')}</li>
      </ul>
      <p><strong>Asunto:</strong> ${escapeHtml(subject)}</p>
      <div style="border:1px solid #C5A880;background:#FBF7F0;border-radius:12px;padding:14px;font-size:15px;line-height:1.5;white-space:pre-wrap">${escapeHtml(message)}</div>
      <p style="color:#888;font-size:12px">${replyTo ? 'Responde a este correo para contestarle directamente.' : 'Este usuario no tiene correo; no se puede responder por correo.'}</p>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject: `[Mis Décimos] ${label}: ${subject}`.slice(0, 200),
        html,
        text: `${label} enviada desde Mis Décimos\nUsuario: ${displayName || '(sin nombre)'}\nCorreo: ${email || '(sin correo)'}\nVersión: ${appVersion || '-'}\n\nAsunto: ${subject}\n\n${message}`,
      }),
    })
    if (!res.ok) {
      console.error('Resend respondió', res.status, (await res.text()).slice(0, 300))
    }

    return json({ ok: true }, 200, headers)
  } catch (err) {
    console.error('Error en support-message:', err)
    return json({ error: 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.' }, 500, headers)
  }
})
