import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  isEmailLinkPath,
  parseEmailLinkParams,
  parseHashSession,
  stripEmailLinkParams,
} from '../emailLinkAuth.ts'
import { parseOAuthReturnError } from '../oauthHelper.ts'

const loc = (pathname: string, search = '', hash = '') => ({ pathname, search, hash })

test('parseEmailLinkParams: token_hash y tipo del enlace del correo', () => {
  assert.deepEqual(parseEmailLinkParams(loc('/entrar', '?token_hash=pkce_abc123DEF456&type=email')), {
    tokenHash: 'pkce_abc123DEF456',
    type: 'email',
  })
  assert.deepEqual(parseEmailLinkParams(loc('/entrar', '?token_hash=abcdef1234567890')), {
    tokenHash: 'abcdef1234567890',
    type: 'email',
  })
  assert.equal(parseEmailLinkParams(loc('/entrar', '?type=email')), null)
  assert.equal(parseEmailLinkParams(loc('/entrar', '?token_hash=abc<script>&type=email')), null)
  assert.equal(parseEmailLinkParams(loc('/entrar', '?token_hash=abcdef1234567890&type=recovery')), null, 'sin recuperar contraseña')
})

test('stripEmailLinkParams: /entrar vuelve a la portada y conserva otros parámetros', () => {
  assert.equal(stripEmailLinkParams(loc('/entrar', '?token_hash=abcdef1234567890&type=email')), '/')
  assert.equal(stripEmailLinkParams(loc('/invite/xyz', '?token_hash=abcdef1234567890&type=email&a=1')), '/invite/xyz?a=1')
  assert.equal(isEmailLinkPath('/entrar/'), true)
  assert.equal(isEmailLinkPath('/'), false)
})

test('parseHashSession: recoge la sesión del fragmento del enlace antiguo', () => {
  assert.deepEqual(parseHashSession('#access_token=a.b.c&refresh_token=r1&token_type=bearer'), {
    access_token: 'a.b.c',
    refresh_token: 'r1',
  })
  assert.equal(parseHashSession('#/invite/abc'), null)
  assert.equal(parseHashSession(''), null)
})

test('Enlace caducado o ya usado: no se confunde con cancelar Google', () => {
  const msg = parseOAuthReturnError(
    { origin: 'https://www.misdecimos.es', ...loc('/', '', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired') }
  )
  assert.ok(msg && msg.includes('ya se ha usado o ha caducado'))
  assert.ok(parseOAuthReturnError({ origin: 'https://www.misdecimos.es', ...loc('/', '?error=access_denied') })?.includes('cancelado'))
})

test('AuthContext valida el enlace con verifyOtp y escucha cambios del fragmento', () => {
  const ctx = readFileSync(resolve(process.cwd(), 'src/context/AuthContext.tsx'), 'utf8')
  assert.ok(ctx.includes('supabase.auth.verifyOtp({ token_hash: link.tokenHash, type: link.type })'))
  assert.ok(ctx.includes("addEventListener('hashchange', handleHashSession)"))
  assert.ok(ctx.includes("removeEventListener('hashchange', handleHashSession)"))
})
