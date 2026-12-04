import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  HELP_FAQ,
  SUPPORT_CATEGORIES,
  SUPPORT_MAX_PER_DAY,
  SUPPORT_MAX_PER_HOUR,
  SUPPORT_MESSAGE_MAX_LENGTH,
  isHelpPagePath,
  sanitizeMultilineText,
  validateSupportMessage,
} from '../supportMessage.ts'

const fnSource = readFileSync('supabase/functions/support-message/index.ts', 'utf8')
const migration = readFileSync('supabase/migrations/20261204180000_support_messages.sql', 'utf8')

test('isHelpPagePath reconoce /ayuda y sus alias', () => {
  for (const p of ['/ayuda', '/ayuda/', '/AYUDA', '/soporte', '/contacto']) assert.equal(isHelpPagePath(p), true, p)
  for (const p of ['/', '/testers', '/ayuda/x', null, undefined]) assert.equal(isHelpPagePath(p), false, String(p))
})

test('validateSupportMessage sanea etiquetas y conserva saltos de línea', () => {
  const r = validateSupportMessage({
    category: 'sugerencia',
    subject: ' <script>alert(1)</script>Idea\r\nnueva ',
    message: 'Hola<img src=x onerror=alert(1)>\r\n\r\n\r\n\r\nQue tal\u0007 javascript:alert(1)',
  })
  assert.ok(r.ok)
  if (!r.ok) return
  assert.equal(r.subject, 'alert(1)Idea nueva')
  assert.equal(r.message, 'Hola\n\nQue tal alert(1)')
  assert.doesNotMatch(r.message, /[<>]/)
})

test('validateSupportMessage rechaza categoría desconocida y textos cortos', () => {
  const base = { category: 'duda', subject: 'Una duda', message: 'Esto es un mensaje válido' }
  assert.equal(validateSupportMessage(base).ok, true)
  assert.equal(validateSupportMessage({ ...base, category: 'admin' }).ok, false)
  assert.equal(validateSupportMessage({ ...base, subject: 'a' }).ok, false)
  assert.equal(validateSupportMessage({ ...base, message: 'corto' }).ok, false)
  assert.equal(validateSupportMessage({ ...base, message: '<b></b>         ' }).ok, false)
})

test('sanitizeMultilineText limita la longitud', () => {
  assert.equal(sanitizeMultilineText('x'.repeat(5000), SUPPORT_MESSAGE_MAX_LENGTH).length, SUPPORT_MESSAGE_MAX_LENGTH)
})

test('categorías y preguntas frecuentes coinciden con el servidor', () => {
  for (const c of SUPPORT_CATEGORIES) {
    assert.match(fnSource, new RegExp(`\\b${c.id}: '`), c.id)
    assert.match(migration, new RegExp(`'${c.id}'`), c.id)
  }
  assert.ok(HELP_FAQ.length >= 8)
  assert.equal(new Set(HELP_FAQ.map((f) => f.id)).size, HELP_FAQ.length)
})

test('support-message: identidad del JWT, límites, escape HTML y sin SQL construido a mano', () => {
  assert.match(fnSource, /auth\.getUser\(token\)/)
  assert.match(fnSource, /user_id: user\.id/)
  assert.doesNotMatch(fnSource, /payload\.(email|userId|user_id)/)
  assert.match(fnSource, new RegExp(`MAX_PER_HOUR = ${SUPPORT_MAX_PER_HOUR}\\b`))
  assert.match(fnSource, new RegExp(`MAX_PER_DAY = ${SUPPORT_MAX_PER_DAY}\\b`))
  assert.match(fnSource, /429/)
  assert.match(fnSource, /escapeHtml\(subject\)/)
  assert.match(fnSource, /escapeHtml\(message\)/)
  assert.match(fnSource, /payload\.website/)
  assert.doesNotMatch(fnSource, /execute_sql|\.rpc\(|`\s*(SELECT|INSERT|UPDATE|DELETE)\b/i)
  // El asunto es de una sola línea (sin inyección de cabeceras)
  assert.match(fnSource, /const subject = sanitizeLine\(/)
})

test('la tabla support_messages solo es accesible por el servidor', () => {
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/)
  assert.match(migration, /REVOKE ALL ON TABLE public\.support_messages FROM anon, authenticated/)
  assert.doesNotMatch(migration, /CREATE POLICY/)
  assert.match(migration, /-- ROLLBACK:/)
})
