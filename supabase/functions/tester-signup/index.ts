import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from "jsr:@supabase/supabase-js@2"

// Edge Function pública (verify_jwt: false) de la página /testers.
// Guarda la solicitud en public.tester_signups y avisa al propietario por correo (Resend).
// Nunca envía correo a la dirección que escribe el visitante (evita usarla para spam).

const ALLOWED_ORIGINS = [
  'https://www.misdecimos.es',
  'https://misdecimos.es',
  'https://dev.misdecimos.es',
]
const MAX_PER_IP_PER_HOUR = 5
const MAX_NOTICES_MESSAGE =
  'Ya has enviado tu correo varias veces y no se mandarán más avisos con este correo. ' +
  'Espera mi respuesta y revisa también la carpeta de correo no deseado (spam).'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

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

function sanitizeText(input: unknown, maxLength: number): string {
  let s = String(input ?? '')
  s = s.replace(/<[^>]*>?/gm, '').replace(/javascript:/gi, '').replace(/data:/gi, '')
  // deno-lint-ignore no-control-regex
  s = s.replace(/[\x00-\x1F\x7F]/g, '').replace(/\s+/g, ' ').trim()
  return s.length > maxLength ? s.substring(0, maxLength).trim() : s
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** Mensaje para que el propietario se lo envíe al tester cuando ya le haya añadido en Play Console. */
function buildTesterReadyMessage(name: string, email: string): string {
  const greeting = name ? `¡Hola ${name}! 👋` : '¡Hola! 👋'
  return `${greeting} Ya te he añadido como tester de Mis Décimos, así que ya puedes activarla y descargarla. ` +
    `Sigue los pasos de esta página (apartado «Instálala así»): https://www.misdecimos.es/testers\n\n` +
    `Recuerda: entra en Google Play con este mismo correo (${email}) y no desinstales la app durante 14 días. ` +
    `¡Muchas gracias por ayudarme! 🙌`
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req: Request) => {
  const headers = corsHeaders(req.headers.get('origin'))
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  if (req.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, headers)

  try {
    const payload = await req.json().catch(() => null)
    if (!payload || typeof payload !== 'object') {
      return json({ error: 'Solicitud no válida.' }, 400, headers)
    }

    // Campo trampa: los bots lo rellenan; respondemos OK sin hacer nada.
    if (String(payload.website ?? '').trim() !== '') {
      return json({ ok: true }, 200, headers)
    }

    const email = String(payload.email ?? '').trim().toLowerCase()
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return json({ error: 'El correo no parece válido.' }, 400, headers)
    }
    if (payload.hasAndroid !== true) {
      return json({ error: 'La prueba de Google Play solo funciona en móviles Android.' }, 400, headers)
    }
    if (payload.acceptedPrivacy !== true) {
      return json({ error: 'Debes aceptar la Política de Privacidad para apuntarte.' }, 400, headers)
    }
    const name = sanitizeText(payload.name, 60)
    const userAgent = sanitizeText(req.headers.get('user-agent'), 300)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    )

    const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'desconocida'
    const salt = Deno.env.get('TESTER_IP_SALT') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    const ipHash = await sha256Hex(`${salt}:${ip}`)

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const { count, error: countErr } = await supabase
      .from('tester_signups')
      .select('id', { count: 'exact', head: true })
      .eq('ip_hash', ipHash)
      .gte('created_at', since)
    if (countErr) throw countErr
    if ((count ?? 0) >= MAX_PER_IP_PER_HOUR) {
      return json({ error: 'Demasiados envíos seguidos. Inténtalo de nuevo más tarde.' }, 429, headers)
    }

    const { error: insertErr } = await supabase
      .from('tester_signups')
      .insert({ email, name: name || null, ip_hash: ipHash, user_agent: userAgent || null })

    // Número de aviso para este correo (1 en el alta; 2 y 3 si lo repite; después no se avisa más).
    let attempt = 1
    if (insertErr) {
      if (insertErr.code !== '23505') throw insertErr
      const { data: bumped, error: bumpErr } = await supabase.rpc('bump_tester_signup', { p_email: email })
      if (bumpErr) throw bumpErr
      if (typeof bumped !== 'number') {
        return json({ error: MAX_NOTICES_MESSAGE }, 409, headers)
      }
      attempt = bumped
    }

    const resendKey = Deno.env.get('RESEND_API_KEY')
    if (!resendKey) {
      console.error('RESEND_API_KEY no configurada: la solicitud se ha guardado pero no se ha avisado.')
      return json({ ok: true, attempt }, 200, headers)
    }

    const to = Deno.env.get('TESTER_SIGNUP_TO') || 'testers@misdecimos.es'
    const from = Deno.env.get('TESTER_SIGNUP_FROM') || 'Mis Décimos <noreply@misdecimos.es>'
    const who = name ? `${name} <${email}>` : email
    const noticeLabel = attempt === 1 ? '' : attempt === 2 ? ' (2.º aviso)' : ' (3.er aviso)'
    const ready = buildTesterReadyMessage(name, email)
    const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Ya puedes instalar Mis Décimos')}&body=${encodeURIComponent(ready)}`
    const html = `
      ${attempt > 1 ? `<p style="color:#9A6B00"><strong>Ha vuelto a enviar el formulario (aviso ${attempt} de 3).</strong></p>` : ''}
      <p>Nueva persona apuntada como tester de <strong>Mis Décimos</strong> (Android):</p>
      <ul>
        <li><strong>Nombre:</strong> ${escapeHtml(name || '(sin nombre)')}</li>
        <li><strong>Correo de Google:</strong> ${escapeHtml(email)}</li>
      </ul>
      <p>Añádelo en Google Play Console → Prueba cerrada → Testers.</p>
      <p style="margin:18px 0 6px"><strong>Mensaje para enviarle cuando le hayas añadido</strong> (cópialo y pégalo en WhatsApp o en un correo):</p>
      <div style="border:1px solid #C5A880;background:#FBF7F0;border-radius:12px;padding:14px;font-size:15px;line-height:1.5;white-space:pre-wrap">${escapeHtml(ready)}</div>
      <p style="margin:14px 0"><a href="${escapeHtml(mailto)}" style="display:inline-block;background:#3A5245;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:bold">Responder con este mensaje</a></p>
      <p style="color:#888;font-size:12px">También puedes responder a este correo para escribirle directamente.</p>`

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: email,
        subject: `Nuevo tester${noticeLabel}: ${who}`.slice(0, 200),
        html,
        text: `Nuevo tester de Mis Décimos\nNombre: ${name || '(sin nombre)'}\nCorreo: ${email}\n\nAñádelo en Play Console → Prueba cerrada → Testers.\n\nMensaje para enviarle cuando le hayas añadido:\n----------\n${ready}\n----------`,
      }),
    })
    if (!res.ok) {
      console.error('Resend respondió', res.status, (await res.text()).slice(0, 300))
    }

    return json({ ok: true, attempt }, 200, headers)
  } catch (err) {
    console.error('Error en tester-signup:', err)
    return json({ error: 'No se ha podido enviar. Inténtalo de nuevo en unos minutos.' }, 500, headers)
  }
})
