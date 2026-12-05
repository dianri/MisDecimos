import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CERTIFY_MODAL_TITLE,
  OWNER_PHOTO_REQUIRED_HINT,
  PARTICIPANT_PHOTO_REQUIRED_HINT,
  PARTICIPANT_WAITING_OWNER_HINT,
  buildOwnerDeclaration,
  buildParticipantDeclaration,
  evaluateCertifyActions,
} from '../certificationTexts.ts'

const ticket = { number: '28939', draw_name: 'Sorteo de Navidad', draw_date: '2026-12-22' }

test('Declaración del propietario: «tener en propiedad» y «haber compartido las participaciones»', () => {
  assert.equal(
    buildOwnerDeclaration(ticket),
    'Declaro bajo mi responsabilidad tener en propiedad el décimo nº 28939 (Sorteo de Navidad, 2026-12-22) y haber compartido las participaciones registradas en esta aplicación.'
  )
  assert.equal(
    buildOwnerDeclaration({ number: '00001' }),
    'Declaro bajo mi responsabilidad tener en propiedad el décimo nº 00001 y haber compartido las participaciones registradas en esta aplicación.'
  )
})

test('Declaraciones con varios décimos del mismo número', () => {
  const multi = { ...ticket, decimo_count: 3 }
  assert.equal(
    buildOwnerDeclaration(multi),
    'Declaro bajo mi responsabilidad tener en propiedad los 3 décimos del nº 28939 (Sorteo de Navidad, 2026-12-22) y haber compartido las participaciones registradas en esta aplicación.'
  )
  assert.equal(
    buildParticipantDeclaration(multi, 33.33),
    'Confirmo mi participación del 33.33% sobre los 3 décimos del nº 28939 (Sorteo de Navidad, 2026-12-22), compartida por su propietario en esta aplicación.'
  )
})

test('Declaración del partícipe incluye su porcentaje', () => {
  assert.equal(
    buildParticipantDeclaration(ticket, 25),
    'Confirmo mi participación del 25% sobre el décimo nº 28939 (Sorteo de Navidad, 2026-12-22), compartida por su propietario en esta aplicación.'
  )
})

test('Títulos y avisos de la sección Firma de acuerdo', () => {
  assert.equal(CERTIFY_MODAL_TITLE, 'Firmar el acuerdo')
})

const base = {
  isOwner: true,
  hasPhoto: true,
  ownerDigitallySigned: false,
  ownerHandwrittenSigned: false,
  currentUserDigitallySigned: false,
  currentUserHandwrittenSigned: false,
}

test('Propietario sin foto: ve ambos botones deshabilitados con el motivo', () => {
  const a = evaluateCertifyActions({ ...base, hasPhoto: false })
  assert.equal(a.showSignOptions, true)
  assert.equal(a.canSignHandwritten, false)
  assert.equal(a.canSignDigital, false)
  assert.equal(a.disabledReason, OWNER_PHOTO_REQUIRED_HINT)
})

test('Propietario con foto: puede firmar con ambos métodos', () => {
  const a = evaluateCertifyActions(base)
  assert.equal(a.canSignHandwritten, true)
  assert.equal(a.canSignDigital, true)
  assert.equal(a.disabledReason, null)
})

test('Propietario con firma manuscrita aún puede añadir el certificado digital', () => {
  const a = evaluateCertifyActions({
    ...base,
    ownerHandwrittenSigned: true,
    currentUserHandwrittenSigned: true,
  })
  assert.equal(a.canSignHandwritten, false)
  assert.equal(a.canSignDigital, true)
  const both = evaluateCertifyActions({
    ...base,
    ownerHandwrittenSigned: true,
    ownerDigitallySigned: true,
    currentUserHandwrittenSigned: true,
    currentUserDigitallySigned: true,
  })
  assert.equal(both.showSignOptions, false)
})

test('Partícipe: debe solicitar la firma hasta que el propietario firme', () => {
  const a = evaluateCertifyActions({ ...base, isOwner: false, userShareStatus: 'ACEPTADA' })
  assert.equal(a.needsOwnerSignature, true)
  assert.equal(a.showSignOptions, false)
  assert.equal(a.disabledReason, PARTICIPANT_WAITING_OWNER_HINT)
})

test('Partícipe: cualquier firma del propietario habilita ambos métodos', () => {
  for (const owner of [
    { ownerHandwrittenSigned: true },
    { ownerDigitallySigned: true },
  ]) {
    const a = evaluateCertifyActions({ ...base, ...owner, isOwner: false, userShareStatus: 'ACEPTADA' })
    assert.equal(a.needsOwnerSignature, false)
    assert.equal(a.canSignHandwritten, true)
    assert.equal(a.canSignDigital, true)
  }
})

test('Partícipe sin foto del propietario ve el motivo; sin participación aceptada no ve opciones', () => {
  const a = evaluateCertifyActions({
    ...base,
    isOwner: false,
    hasPhoto: false,
    ownerHandwrittenSigned: true,
    userShareStatus: 'ACEPTADA',
  })
  assert.equal(a.canSignDigital, false)
  assert.equal(a.disabledReason, PARTICIPANT_PHOTO_REQUIRED_HINT)
  const pending = evaluateCertifyActions({ ...base, isOwner: false, userShareStatus: 'PENDIENTE' })
  assert.equal(pending.showSignOptions, false)
  assert.equal(pending.needsOwnerSignature, false)
})

test('La pestaña Acuerdo usa la sección unificada y los textos nuevos', () => {
  const tab = readFileSync(resolve(process.cwd(), 'src/components/tickets/LegalCertificationTab.tsx'), 'utf8')
  const hw = readFileSync(resolve(process.cwd(), 'src/components/tickets/HandwrittenSignatureTab.tsx'), 'utf8')
  assert.ok(tab.includes('Foto del décimo'))
  assert.ok(tab.includes('CERTIFY_SECTION_TITLE'))
  assert.ok(tab.includes('Firma táctil'))
  assert.ok(!tab.includes('Firma manuscrita'))
  assert.ok(!tab.includes('Acuerdo privado: se recomienda'))
  assert.ok(!tab.includes('Anverso del décimo {ticket.number}'))
  assert.ok(tab.includes('Certificado digital'))
  assert.ok(tab.includes('Solicitar que el propietario lo firme'))
  for (const old of [
    'Certificado Digital (Opcional)',
    'Validez jurídica plena',
    'Acuerdo privado con firma táctil',
    'Certificar custodia del décimo',
    'depositario físico',
    'custodiar las participaciones',
  ]) {
    assert.ok(!tab.includes(old), `LegalCertificationTab aún contiene «${old}»`)
    assert.ok(!hw.includes(old), `HandwrittenSignatureTab aún contiene «${old}»`)
  }
  assert.ok(hw.includes('Firma táctil del propietario'))
  assert.ok(!hw.includes('Firma Manuscrita'))
  assert.ok(!hw.includes('poseer físicamente'))
})

test('Avisos del servidor hablan de «acuerdo» y de «firma táctil» (migración v1.27.0)', () => {
  const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20261205100000_agreement_notification_texts.sql'), 'utf8')
  const [active] = sql.split('-- ROLLBACK:')
  assert.ok(active.includes("'Acuerdo firmado con certificado digital'"))
  assert.ok(active.includes('firma táctil el acuerdo del décimo'))
  assert.ok(active.includes('te pide que firmes el acuerdo del décimo'))
  assert.ok(!active.includes('certifiques legalmente'))
  assert.ok(!active.includes('forma manuscrita'))
  assert.ok(sql.includes('-- ROLLBACK:'))
})
