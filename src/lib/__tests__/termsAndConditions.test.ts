import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CURRENT_TERMS_VERSION,
  TERMS_AND_CONDITIONS_SECTIONS,
  TERMS_AND_CONDITIONS_TITLE,
  hasAcceptedCurrentTerms,
} from '../termsAndConditions.ts'

test('termsAndConditions - version vigente (2026-12-v2) y 8 secciones del texto del propietario', () => {
  assert.equal(CURRENT_TERMS_VERSION, '2026-12-v2')
  assert.equal(TERMS_AND_CONDITIONS_TITLE, 'Términos y Condiciones de Uso')
  assert.equal(TERMS_AND_CONDITIONS_SECTIONS.length, 8)
  assert.equal(TERMS_AND_CONDITIONS_SECTIONS[0].title, '1. Objeto, gratuidad y publicidad')
  assert.equal(TERMS_AND_CONDITIONS_SECTIONS[7].title, '8. Modificaciones, nulidad parcial, contacto y ley aplicable')
  const all = TERMS_AND_CONDITIONS_SECTIONS.map((s) => s.body).join('\n')
  assert.match(all, /se financia mediante la inserción de publicidad/)
  assert.match(all, /únicamente puede archivarse/)
  assert.match(all, /Ley 16\/2012/)
  // Los párrafos se separan con línea en blanco (whitespace-pre-line en la página y el modal)
  assert.match(TERMS_AND_CONDITIONS_SECTIONS[0].body, /\n\n/)

  for (const section of TERMS_AND_CONDITIONS_SECTIONS) {
    assert.ok(section.id.trim().length > 0)
    assert.ok(section.title.trim().length > 5)
    assert.ok(section.body.trim().length > 30)
  }
})

test('hasAcceptedCurrentTerms - valida perfil de Supabase y preferencia local', () => {
  assert.equal(
    hasAcceptedCurrentTerms(
      { terms_version: CURRENT_TERMS_VERSION, terms_accepted_at: '2026-11-30T00:00:00Z' },
      null
    ),
    true
  )
  assert.equal(hasAcceptedCurrentTerms(null, CURRENT_TERMS_VERSION), true)
  assert.equal(hasAcceptedCurrentTerms({ terms_version: '2025-01-v1' }, null), false)
  assert.equal(hasAcceptedCurrentTerms(null, null), false)
})
