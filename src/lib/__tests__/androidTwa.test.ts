import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { APP_PUBLIC_ORIGIN } from '../appDomain.ts'

const ROOT_DIR = resolve(import.meta.dirname, '../../..')
const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(resolve(ROOT_DIR, path), 'utf8')) as T

interface TwaManifest {
  packageId: string
  host: string
  startUrl: string
  enableNotifications: boolean
  signingKey: { alias: string }
}
interface AssetLink {
  relation: string[]
  target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] }
}

test('app Android (TWA) - abre el dominio público de la app', () => {
  const twa = readJson<TwaManifest>('android/twa-manifest.json')
  assert.equal(`https://${twa.host}`, APP_PUBLIC_ORIGIN)
  assert.equal(twa.startUrl, '/')
  assert.equal(twa.enableNotifications, true)
})

test('assetlinks.json - autoriza el paquete de la app Android con una huella SHA-256 válida', () => {
  const twa = readJson<TwaManifest>('android/twa-manifest.json')
  const links = readJson<AssetLink[]>('public/.well-known/assetlinks.json')
  const android = links.find((l) => l.target.namespace === 'android_app')
  assert.ok(android, 'falta la entrada android_app')
  assert.deepEqual(android.relation, ['delegate_permission/common.handle_all_urls'])
  assert.equal(android.target.package_name, twa.packageId)
  const fps = android.target.sha256_cert_fingerprints
  // Clave de subida (APK manual) + claves de firma de Google Play (app de la tienda)
  assert.ok(fps.length >= 2, 'faltan las huellas de la firma de Google Play')
  assert.equal(new Set(fps).size, fps.length, 'huellas duplicadas')
  for (const fp of android.target.sha256_cert_fingerprints) {
    assert.match(fp, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
  }
})

test('vercel.json - sirve assetlinks.json como JSON', () => {
  const config = readJson<{
    headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>
  }>('vercel.json')
  const rule = config.headers.find((h) => h.source === '/.well-known/assetlinks.json')
  assert.ok(rule)
  assert.equal(rule.headers.find((h) => h.key === 'Content-Type')?.value, 'application/json')
  // Sin caché: si cambian las huellas, Chrome debe ver la versión nueva al momento
  assert.match(rule.headers.find((h) => h.key === 'Cache-Control')?.value ?? '', /max-age=0/)
})

test('la clave de firma de Android no se versiona', () => {
  const ignore = readFileSync(resolve(ROOT_DIR, 'android/.gitignore'), 'utf8')
  assert.match(ignore, /^\*\.keystore$/m)
  assert.match(ignore, /^\*\.jks$/m)
})
