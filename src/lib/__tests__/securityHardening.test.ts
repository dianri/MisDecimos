import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')

test('perfil propio: se lee con la RPC get_my_profile, no con select(*) de la tabla', () => {
  const src = read('src/context/AuthContext.tsx')
  assert.ok(src.includes("rpc('get_my_profile')"))
  assert.ok(!/from\('profiles'\)\s*\.select\('\*'\)/.test(src))
})

test('los embebidos de perfiles ajenos no piden email ni teléfono', () => {
  for (const file of ['src/pages/TicketDetailPage.tsx', 'src/pages/AuditPage.tsx', 'src/services/inviteService.ts']) {
    const src = read(file)
    const embeds = src.match(/profiles[!:][^)]*\)/g) ?? []
    for (const e of embeds) assert.ok(!/email|phone/.test(e), `${file}: ${e}`)
    assert.ok(!src.includes(".select('display_name, email')"), file)
  }
})

test('push-sw: solo abre rutas del propio origen', () => {
  const code = read('public/push-sw.js')
  const listeners: Record<string, (e: unknown) => void> = {}
  const sandbox = {
    self: {
      location: { origin: 'https://www.misdecimos.es' },
      addEventListener: (name: string, fn: (e: unknown) => void) => (listeners[name] = fn),
      registration: { showNotification: () => Promise.resolve() },
    },
    clients: {},
    URL,
    String,
  }
  vm.runInNewContext(`${code}\nself.safeAppPath = safeAppPath`, sandbox)
  const safe = (sandbox.self as unknown as { safeAppPath: (t: unknown, f: string) => string }).safeAppPath
  assert.equal(safe('/billetes/1?tab=certification', '/alertas'), '/billetes/1?tab=certification')
  assert.equal(safe('https://www.misdecimos.es/alertas', '/x'), '/alertas')
  assert.equal(safe('https://evil.example/phish', '/alertas'), '/alertas')
  assert.equal(safe('javascript:alert(1)', '/alertas'), '/alertas')
  assert.equal(safe('//evil.example/a', '/alertas'), '/alertas')
  assert.equal(safe(undefined, '/billetes/9'), '/billetes/9')
})

test('CSP: sin scripts en línea y orígenes limitados', () => {
  const vercel = JSON.parse(read('vercel.json')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
  }
  const csp = vercel.headers
    .flatMap((h) => h.headers)
    .find((h) => h.key === 'Content-Security-Policy')?.value
  assert.ok(csp, 'falta la cabecera CSP')
  assert.match(csp!, /script-src 'self'(;|$)/)
  assert.ok(!csp!.includes("'unsafe-eval'"))
  assert.match(csp!, /frame-ancestors 'none'/)
  assert.match(csp!, /object-src 'none'/)
  assert.match(csp!, /connect-src 'self' https:\/\/xmdghpyfrblmtjtevtru\.supabase\.co wss:/)

  const html = read('index.html')
  const inline = html.match(/<script(?![^>]*\bsrc=)[^>]*>/g) ?? []
  assert.deepEqual(inline, [], 'index.html no debe tener scripts en línea')
  assert.ok(html.includes('<script src="/theme-init.js"></script>'))
  assert.ok(read('public/theme-init.js').includes('misdecimos_theme_mode'))
})

test('autofirma-relay: limita el tamaño de dat', () => {
  const src = read('supabase/functions/autofirma-relay/index.ts')
  assert.ok(src.includes('const MAX_DAT_LENGTH = 64 * 1024'))
  assert.ok(src.includes("'ERR_TOO_LARGE'") && src.includes('status: 413'))
})
