import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import {
  APP_PUBLIC_ORIGIN,
  APP_REGISTRABLE_DOMAIN,
  LEGACY_APP_HOSTNAME,
  resolveWebAuthnRpId,
} from '../appDomain.ts'

const ROOT_DIR = resolve(import.meta.dirname, '../../..')

test('appDomain - el dominio público es www.misdecimos.es', () => {
  assert.equal(APP_PUBLIC_ORIGIN, 'https://www.misdecimos.es')
  assert.equal(APP_REGISTRABLE_DOMAIN, 'misdecimos.es')
})

test('resolveWebAuthnRpId - usa el dominio registrable en el apex y en www', () => {
  assert.equal(resolveWebAuthnRpId('misdecimos.es'), 'misdecimos.es')
  assert.equal(resolveWebAuthnRpId('www.misdecimos.es'), 'misdecimos.es')
  assert.equal(resolveWebAuthnRpId('WWW.MisDecimos.es '), 'misdecimos.es')
  assert.equal(resolveWebAuthnRpId('localhost'), undefined)
  assert.equal(resolveWebAuthnRpId(undefined), undefined)
  // Un dominio que solo termina igual no es subdominio
  assert.equal(resolveWebAuthnRpId('fakemisdecimos.es'), 'fakemisdecimos.es')
  assert.equal(resolveWebAuthnRpId(LEGACY_APP_HOSTNAME), LEGACY_APP_HOSTNAME)
})

function listFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === '__tests__') continue
      out.push(...listFiles(full))
    } else if (/\.(ts|tsx|js|html|json|webmanifest)$/.test(entry)) {
      out.push(full)
    }
  }
  return out
}

test('appDomain - ningún archivo de la app genera URLs con el dominio anterior', () => {
  const files = [
    ...listFiles(resolve(ROOT_DIR, 'src')),
    ...listFiles(resolve(ROOT_DIR, 'public')),
    ...listFiles(resolve(ROOT_DIR, 'supabase/functions')),
    resolve(ROOT_DIR, 'index.html'),
    resolve(ROOT_DIR, 'vite.config.ts'),
  ]
  const offenders = files
    .filter((file) => !file.endsWith('appDomain.ts'))
    .filter((file) => /https?:\/\/misdecimos\.dianrie\.com/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(ROOT_DIR, file))
  assert.deepEqual(offenders, [], 'Usa APP_PUBLIC_ORIGIN (src/lib/appDomain.ts)')
})

test('vercel.json - envía cabeceras de seguridad en todas las rutas', () => {
  const config = JSON.parse(readFileSync(resolve(ROOT_DIR, 'vercel.json'), 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
  }
  const global = config.headers.find((h) => h.source === '/(.*)')
  assert.ok(global)
  const keys = new Map(global.headers.map((h) => [h.key, h.value]))
  assert.equal(keys.get('X-Content-Type-Options'), 'nosniff')
  assert.equal(keys.get('X-Frame-Options'), 'DENY')
  assert.equal(keys.get('Referrer-Policy'), 'strict-origin-when-cross-origin')
  assert.match(keys.get('Permissions-Policy') ?? '', /camera=\(self\)/)
})

test('vercel.json - la CSP permite el Supabase de producción y el de pre-producción (staging)', () => {
  const config = JSON.parse(readFileSync(resolve(ROOT_DIR, 'vercel.json'), 'utf8')) as {
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
  }
  const csp =
    config.headers
      .flatMap((h) => h.headers)
      .find((h) => h.key === 'Content-Security-Policy')?.value ?? ''
  const directive = (name: string) =>
    csp.split(';').map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? ''
  for (const ref of ['xmdghpyfrblmtjtevtru', 'lpwhggayqccsmszijmqj']) {
    assert.ok(directive('connect-src').includes(`https://${ref}.supabase.co`), `connect-src https ${ref}`)
    assert.ok(directive('connect-src').includes(`wss://${ref}.supabase.co`), `connect-src wss ${ref}`)
    assert.ok(directive('img-src').includes(`https://${ref}.supabase.co`), `img-src ${ref}`)
  }
})
