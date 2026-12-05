import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { shouldShowPasswordLogin } from '../passwordLogin.ts'

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36'

test('shouldShowPasswordLogin: solo en la app de Android o con ?acceso=revisor', () => {
  assert.equal(shouldShowPasswordLogin({ userAgent: ANDROID, isStandalone: true }), true)
  assert.equal(shouldShowPasswordLogin({ userAgent: ANDROID, isStandalone: false, referrer: 'android-app://es.misdecimos.app/' }), true)
  assert.equal(shouldShowPasswordLogin({ userAgent: ANDROID, isStandalone: false }), false, 'Chrome de Android en la web')
  assert.equal(shouldShowPasswordLogin({ userAgent: IPHONE, isStandalone: true }), false)
  assert.equal(shouldShowPasswordLogin({ userAgent: DESKTOP, isStandalone: false }), false)
  assert.equal(shouldShowPasswordLogin({ userAgent: DESKTOP, isStandalone: false, search: '?acceso=revisor' }), true)
  assert.equal(shouldShowPasswordLogin({ userAgent: DESKTOP, isStandalone: false, search: '?acceso=otro' }), false)
})

test('Pantalla de entrada: sin contenedor, Google primero, «Código por correo» desplegable y Términos aparte', () => {
  const login = readFileSync(resolve(process.cwd(), 'src/pages/LoginPage.tsx'), 'utf8')
  assert.ok(!login.includes('rounded-[22px] shadow-xl'), 'Sin tarjeta contenedora')
  assert.ok(login.indexOf('<span>Continuar con Google</span>') < login.indexOf('<span>Código por correo</span>'), 'Google va primero')
  assert.ok(login.includes('isEmailFormOpen'), 'El formulario de correo se despliega al pulsar')
  assert.ok(login.includes('showPasswordLogin &&'), 'Contraseña solo en la app de Android o con ?acceso=revisor')
  assert.ok(!login.includes('o continúa con'))
  // La casilla de Términos va una sola vez, fuera de los métodos de acceso
  assert.equal(login.split('{termsCheckbox}').length - 1, 1)
})
