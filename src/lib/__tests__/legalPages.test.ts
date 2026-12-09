import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  ACCOUNT_DELETION_SUBJECT,
  LEGAL_CONTACT_EMAIL,
  buildAccountDeletionMailto,
  getLegalPageContent,
  getLegalPageFromPath,
} from '../legalPages.ts'
import { CURRENT_TERMS_VERSION, TERMS_AND_CONDITIONS_SECTIONS } from '../termsAndConditions.ts'

test('getLegalPageFromPath - rutas públicas /privacidad y /terminos', () => {
  assert.equal(getLegalPageFromPath('/privacidad'), 'privacidad')
  assert.equal(getLegalPageFromPath('/Privacidad/'), 'privacidad')
  assert.equal(getLegalPageFromPath('/terminos'), 'terminos')
  assert.equal(getLegalPageFromPath('/terminos-y-condiciones'), 'terminos')
  assert.equal(getLegalPageFromPath('/'), null)
  assert.equal(getLegalPageFromPath('/invite/abc'), null)
  assert.equal(getLegalPageFromPath(undefined), null)
})

test('getLegalPageContent - los términos públicos son los mismos que se aceptan al entrar', () => {
  const terms = getLegalPageContent('terminos')
  assert.equal(terms.version, CURRENT_TERMS_VERSION)
  assert.deepEqual(terms.sections, TERMS_AND_CONDITIONS_SECTIONS)
})

test('getLegalPageContent - la política de privacidad menciona Google, proveedores, derechos y contacto', () => {
  const privacy = getLegalPageContent('privacidad')
  const text = privacy.sections.map((s) => s.body).join(' ')
  for (const word of ['Google', 'Supabase', 'Vercel', 'Resend', 'AEPD', 'supresión', 'mayores de 18']) {
    assert.ok(text.includes(word) || text.includes(word.toLowerCase()), `falta «${word}»`)
  }
  assert.ok(text.includes(LEGAL_CONTACT_EMAIL))
})

test('App - las páginas legales se muestran antes de exigir sesión', () => {
  const app = readFileSync(resolve(import.meta.dirname, '../../App.tsx'), 'utf8')
  assert.ok(app.indexOf('getLegalPageFromPath') < app.indexOf('<LoginPage />'))
})

test('eliminar-cuenta - ruta pública con pasos, datos borrados, conservados y plazos', () => {
  assert.equal(getLegalPageFromPath('/eliminar-cuenta'), 'eliminar-cuenta')
  assert.equal(getLegalPageFromPath('/borrar-cuenta/'), 'eliminar-cuenta')
  const page = getLegalPageContent('eliminar-cuenta')
  assert.match(page.title, /Mis Décimos/)
  const text = page.sections.map((s) => s.body).join(' ')
  for (const word of ['Perfil', 'Eliminar mi cuenta', 'ELIMINAR', LEGAL_CONTACT_EMAIL, '30 días', '5 años', '17.3.e', 'se aplaza', 'avisamos']) {
    assert.ok(text.includes(word), `falta «${word}»`)
  }
  assert.ok(page.sections.some((s) => s.id === 'se-borra'))
  assert.ok(page.sections.some((s) => s.id === 'se-conserva'))
})

test('buildAccountDeletionMailto - correo a privacidad con asunto y el correo de la cuenta', () => {
  const url = buildAccountDeletionMailto('ana@example.com')
  assert.ok(url.startsWith(`mailto:${LEGAL_CONTACT_EMAIL}?subject=`))
  const params = new URLSearchParams(url.split('?')[1])
  assert.equal(params.get('subject'), ACCOUNT_DELETION_SUBJECT)
  assert.match(params.get('body') ?? '', /Correo de la cuenta: ana@example\.com/)
  assert.match(new URLSearchParams(buildAccountDeletionMailto(null).split('?')[1]).get('body') ?? '', /indícalo/)
})
