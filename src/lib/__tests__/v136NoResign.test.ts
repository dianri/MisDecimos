import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildShareChangeHistory } from '../sharingRules.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('v1.36.0: los cambios de porcentaje se anotan en el anexo del documento', () => {
  const items = buildShareChangeHistory([
    { action: 'PARTICIPACION_CANCELADA', created_at: '2026-12-06T12:00:00Z', percentage: 25, metadata: { mode: 'repartir', each_percentage: 8.33, recipients: 3 } },
    { action: 'PARTICIPACION_RECHAZADA', created_at: '2026-12-06T10:00:00Z', percentage: 25, metadata: { regenerated_invite_id: 'x' } },
    { action: 'PARTICIPACION_CANCELADA', created_at: '2026-12-06T13:00:00Z', percentage: 10, metadata: {} },
    { action: 'PARTICIPACION_CREADA', created_at: '2026-12-06T09:00:00Z', percentage: 25, metadata: {} },
  ])
  assert.deepEqual(items.map((i) => i.event_type), [
    'INVITE_REJECTED_REGENERATED',
    'INVITE_DELETED_REDISTRIBUTED',
    'INVITE_DELETED_RECOVERED',
  ])
  assert.match(items[0].detail, /se creó otra invitación del mismo porcentaje/)
  assert.match(items[1].detail, /entre 3 partes \(8,33\u00a0% cada una\)/)
  assert.match(items[1].detail, /firmas existentes siguen siendo válidas/)
  assert.match(items[2].detail, /vuelve al propietario/)
})

test('v1.36.0: sin «Volver a firmar» en la app y una firma por participación en el servidor', () => {
  for (const p of [
    '../../components/tickets/LegalCertificationTab.tsx',
    '../../components/tickets/HandwrittenSignatureTab.tsx',
    '../signatureRows.ts',
    '../sharingRules.ts',
  ]) {
    const src = read(p)
    assert.ok(!src.includes('Volver a firmar'), `${p} no debe pedir volver a firmar`)
    assert.ok(!/allowResign|resignShareIds|evaluateResign|buildResignBanner/.test(src), p)
  }
  const legal = read('../../components/tickets/LegalCertificationTab.tsx')
  assert.ok(legal.includes('buildShareChangeHistory(auditEvents)'))
  const pdf = read('../legalPdfGenerator.ts')
  assert.ok(pdf.includes("case 'INVITE_DELETED_REDISTRIBUTED':"))
  assert.ok(pdf.includes('if (ev.detail) actorDetailLine = ev.detail'))

  const m = read('../../../supabase/migrations/20261206120000_one_signature_per_participation.sql')
  const body = m.slice(0, m.indexOf('-- ROLLBACK:'))
  assert.ok(body.includes("raise exception 'Ya has firmado esta participación'"))
  assert.ok(!body.includes('v_last_signed_pct'))
  assert.ok(m.includes('-- ROLLBACK:'))
})

test('v1.36.0: el mismo escudo dorado para firma táctil y certificado digital', () => {
  const list = read('../../components/tickets/TicketListItemCard.tsx')
  assert.ok(!list.includes('PenLine'))
  assert.ok(list.includes('<ShieldCheck className="w-6 h-6 text-[#C5A880]"'))
  const card = read('../../components/tickets/RealisticTicketCard.tsx')
  assert.ok(card.includes('{sealStatus?.isSigned ? (\n                    <ShieldCheck'))
})
