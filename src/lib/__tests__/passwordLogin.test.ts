import test from 'node:test'
import assert from 'node:assert/strict'
import { PASSWORD_LOGIN_TERMS_ERROR, validatePasswordLogin } from '../passwordLogin.ts'
import { translateAuthError } from '../authErrorMessages.ts'

test('validatePasswordLogin - normaliza el correo y conserva la contraseña tal cual', () => {
  assert.deepEqual(
    validatePasswordLogin({ email: '  Revision@MisDecimos.es ', password: ' clave secreta ', acceptedTerms: true }),
    { ok: true, email: 'revision@misdecimos.es', password: ' clave secreta ' }
  )
})

test('validatePasswordLogin - rechaza correo no válido, contraseña vacía o términos sin aceptar', () => {
  assert.equal(validatePasswordLogin({ email: 'no-es-correo', password: 'x', acceptedTerms: true }).ok, false)
  assert.equal(validatePasswordLogin({ email: 'a@b.es', password: '', acceptedTerms: true }).ok, false)
  const noTerms = validatePasswordLogin({ email: 'a@b.es', password: 'x', acceptedTerms: false })
  assert.deepEqual(noTerms, { ok: false, error: PASSWORD_LOGIN_TERMS_ERROR })
})

test('translateAuthError - credenciales incorrectas en español', () => {
  assert.equal(
    translateAuthError({ message: 'Invalid login credentials', code: 'invalid_credentials', status: 400 }, 'x'),
    'Correo o contraseña incorrectos.'
  )
  assert.equal(translateAuthError({ message: 'Invalid login credentials' }, 'x'), 'Correo o contraseña incorrectos.')
})
