import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { translateAuthError } from '../authErrorMessages.ts'
import { cameraStartErrorMessage } from '../scannerCamera.ts'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
const FB = 'genérico'

test('translateAuthError - los errores de Supabase Auth se muestran en español', () => {
  assert.equal(
    translateAuthError(new Error('For security purposes, you can only request this after 4 seconds.'), FB),
    'Por seguridad, espera 4 segundos antes de pedir otro código.'
  )
  assert.match(translateAuthError(new Error('only request this after 1 second'), FB), /1 segundo antes/)
  assert.match(translateAuthError({ message: 'Email rate limit exceeded', code: 'over_email_send_rate_limit' }, FB), /demasiados códigos/)
  assert.match(translateAuthError({ message: 'Token has expired or is invalid', code: 'otp_expired' }, FB), /caducado/)
  assert.match(translateAuthError(new Error('Unable to validate email address: invalid format'), FB), /correo electrónico no es válido/)
  assert.match(translateAuthError(new TypeError('Failed to fetch'), FB), /No hay conexión/)
  assert.equal(translateAuthError(new Error('Something unexpected happened'), FB), FB)
  assert.equal(translateAuthError(null, FB), FB)
})

test('cameraStartErrorMessage - mensaje según el motivo real del fallo', () => {
  assert.match(cameraStartErrorMessage(new Error('x'), true), /Permiso de cámara denegado/)
  assert.match(
    cameraStartErrorMessage('Error getting userMedia, error = NotFoundError: Requested device not found', false),
    /No se ha encontrado ninguna cámara/
  )
  assert.match(cameraStartErrorMessage(Object.assign(new Error('Could not start video source'), { name: 'NotReadableError' }), false), /ocupada/)
  assert.match(cameraStartErrorMessage(new Error('raro'), false), /No se ha podido activar la cámara/)
  assert.ok(!read('src/components/tickets/BarcodeScannerModal.tsx').includes('se pausó al cambiar de aplicación'))
})

test('textos: resultado simulado, firma .p12 y autoridades admitidas', () => {
  assert.ok(read('src/components/tickets/PrizeCheckCard.tsx').includes("check_source === 'simulacion' ? 'Resultado simulado · Prueba'"))
  const modal = read('src/components/tickets/CertificateSignModal.tsx')
  assert.ok(!modal.includes('nunca se envían al servidor'))
  assert.ok(modal.includes('parte pública del certificado'))
  assert.ok(!read('src/components/tickets/HandwrittenSignatureTab.tsx').includes('DNIe'))
  const login = read('src/pages/LoginPage.tsx')
  assert.ok(!login.includes('err instanceof Error ? err.message'))
})

test('avisos de cobro: marca de simulación e importe en formato español', () => {
  const file = readdirSync(resolve(process.cwd(), 'supabase/migrations')).find((f) =>
    f.endsWith('_payout_notifications_simulation_label.sql')
  )
  assert.ok(file)
  const sql = read(`supabase/migrations/${file}`)
  const body = sql.slice(0, sql.indexOf('-- ROLLBACK:'))
  assert.equal((body.match(/'🧪 Simulación: '/g) || []).length, 3)
  assert.equal((body.match(/translate\(to_char\(/g) || []).length, 2)
  assert.ok(!body.includes("'FM999G999G999D00') || ' €"))
  assert.ok(sql.includes('-- ROLLBACK:'))
})
