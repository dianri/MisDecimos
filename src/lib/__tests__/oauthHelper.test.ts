import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildOAuthRedirectTo,
  isIosDevice,
  parseOAuthReturnError,
  shouldShowGoogleSignIn,
  stripOAuthErrorParams,
} from '../oauthHelper.ts'

const ORIGIN = 'https://www.misdecimos.es'
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IPAD_DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'

test('buildOAuthRedirectTo - vuelve a la misma ruta (enlace de invitación) sin restos de OAuth', () => {
  assert.equal(buildOAuthRedirectTo({ origin: ORIGIN, pathname: '/' }), `${ORIGIN}/`)
  assert.equal(
    buildOAuthRedirectTo({ origin: ORIGIN, pathname: '/invite/AbC123' }),
    `${ORIGIN}/invite/AbC123`
  )
  assert.equal(
    buildOAuthRedirectTo({
      origin: ORIGIN,
      pathname: '/billetes/abc',
      search: '?tab=certification&error=access_denied&error_description=x',
    }),
    `${ORIGIN}/billetes/abc?tab=certification`
  )
  assert.equal(buildOAuthRedirectTo({ origin: ORIGIN, pathname: '' }), `${ORIGIN}/`)
})

test('parseOAuthReturnError - sin error devuelve null', () => {
  assert.equal(parseOAuthReturnError({ origin: ORIGIN, pathname: '/', search: '', hash: '' }), null)
  assert.equal(
    parseOAuthReturnError({ origin: ORIGIN, pathname: '/', hash: '#access_token=x&refresh_token=y' }),
    null
  )
})

test('parseOAuthReturnError - cancelado, proveedor desactivado y error genérico en español', () => {
  assert.match(
    parseOAuthReturnError({
      origin: ORIGIN,
      pathname: '/',
      search: '?error=access_denied&error_description=The+user+denied+the+request',
    }) ?? '',
    /Has cancelado/
  )
  assert.match(
    parseOAuthReturnError({
      origin: ORIGIN,
      pathname: '/',
      hash: '#error=invalid_request&error_code=400&error_description=Unsupported+provider%3A+provider+is+not+enabled',
    }) ?? '',
    /no está disponible/
  )
  assert.match(
    parseOAuthReturnError({ origin: ORIGIN, pathname: '/', search: '?error=server_error' }) ?? '',
    /No se ha podido iniciar sesión con Google/
  )
})

test('stripOAuthErrorParams - limpia el error y conserva la ruta y otros parámetros', () => {
  assert.equal(
    stripOAuthErrorParams({
      origin: ORIGIN,
      pathname: '/invite/AbC123',
      search: '?error=access_denied&error_description=x&utm=1',
    }),
    '/invite/AbC123?utm=1'
  )
  assert.equal(
    stripOAuthErrorParams({ origin: ORIGIN, pathname: '/', hash: '#error=server_error&error_description=x' }),
    '/'
  )
})

test('shouldShowGoogleSignIn - se oculta solo en la app instalada de iPhone/iPad', () => {
  assert.equal(shouldShowGoogleSignIn({ userAgent: IPHONE_UA, isStandalone: true }), false)
  assert.equal(shouldShowGoogleSignIn({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 5, isStandalone: true }), false)
  assert.equal(shouldShowGoogleSignIn({ userAgent: IPHONE_UA, isStandalone: false }), true)
  assert.equal(shouldShowGoogleSignIn({ userAgent: ANDROID_UA, isStandalone: true }), true)
  assert.equal(shouldShowGoogleSignIn({ userAgent: IPAD_DESKTOP_UA, maxTouchPoints: 0, isStandalone: true }), true)
  assert.equal(isIosDevice(ANDROID_UA), false)
})

test('describeSignInMethods - identidades vinculadas sin duplicados', async () => {
  const { describeSignInMethods } = await import('../oauthHelper.ts')
  assert.deepEqual(describeSignInMethods([{ provider: 'email' }, { provider: 'google' }]), [
    'Código por correo',
    'Google',
  ])
  assert.deepEqual(describeSignInMethods([{ provider: 'google' }, { provider: 'google' }]), ['Google'])
  assert.deepEqual(describeSignInMethods([], 'email'), ['Código por correo'])
  assert.deepEqual(describeSignInMethods(null), [])
})
