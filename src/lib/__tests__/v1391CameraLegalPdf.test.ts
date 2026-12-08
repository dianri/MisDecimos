import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { cameraPermissionHelp, detectCameraHelpPlatform } from '../cameraPermissionHelp.ts'
import {
  PDF_LIABILITY_DISCLAIMER,
  generateLegalCustodyPdf,
  generateHandwrittenAgreementPdf,
  wrapPdfText,
} from '../legalPdfGenerator.ts'

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8')
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1'

test('cámara: detecta el dispositivo para dar instrucciones', () => {
  assert.equal(detectCameraHelpPlatform({ userAgent: ANDROID, isStandalone: false }), 'android-browser')
  assert.equal(detectCameraHelpPlatform({ userAgent: ANDROID, isStandalone: true }), 'android-app')
  assert.equal(
    detectCameraHelpPlatform({ userAgent: ANDROID, isStandalone: false, referrer: 'android-app://es.misdecimos.twa/' }),
    'android-app'
  )
  assert.equal(detectCameraHelpPlatform({ userAgent: IPHONE, isStandalone: false }), 'ios')
  // iPad con escritorio solicitado
  assert.equal(
    detectCameraHelpPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', isStandalone: false, maxTouchPoints: 5 }),
    'ios'
  )
  assert.equal(detectCameraHelpPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', isStandalone: false }), 'desktop')
})

test('cámara: instrucciones concretas por plataforma', () => {
  const app = cameraPermissionHelp('android-app')
  assert.match(app.steps.join(' '), /Información de la app/)
  assert.match(app.steps.join(' '), /Permisos.*Cámara/)
  assert.match(app.fallback ?? '', /Configuración de sitios/)
  assert.match(cameraPermissionHelp('android-browser').steps.join(' '), /izquierda de la dirección/)
  assert.match(cameraPermissionHelp('ios').steps.join(' '), /Ajustes del sitio web/)
  for (const p of ['android-app', 'android-browser', 'ios', 'desktop'] as const) {
    assert.match(cameraPermissionHelp(p).steps.join(' '), /Reintentar/)
  }
  const modal = read('src/components/tickets/BarcodeScannerModal.tsx')
  assert.match(modal, /Introducir a mano/)
  assert.match(modal, /cameraPermissionHelp\(currentCameraHelpPlatform\(\)\)/)
})

test('PDF: «Acuerdo legal de custodia», sin «certificado legal» y con exención al final', async () => {
  const src = read('src/lib/legalPdfGenerator.ts')
  assert.match(src, /ACUERDO LEGAL DE CUSTODIA/)
  assert.doesNotMatch(src, /CERTIFICADO LEGAL/)
  assert.doesNotMatch(src, /CERTIFICACION (DIGITAL )?DEL DEPOSITARIO/)
  assert.match(PDF_LIABILITY_DISCLAIMER, /no se hace responsable del cumplimiento de este acuerdo/)
  assert.match(PDF_LIABILITY_DISCLAIMER, /No es una entidad certificadora ni intermediaria/)
  // Aparece en los dos documentos
  assert.equal((src.match(/PDF_LIABILITY_DISCLAIMER, fontRegular/g) || []).length, 2)

  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const lines = wrapPdfText(PDF_LIABILITY_DISCLAIMER, font, 8, 511)
  assert.ok(lines.length >= 2)
  for (const l of lines) assert.ok(font.widthOfTextAtSize(l, 8) <= 511)

  const bytes = await generateLegalCustodyPdf({
    ticket: { id: 't', number: '79432', serie: '012', fraccion: '04', draw_name: 'Navidad', draw_date: '2026-12-22', ticket_price: 20 },
    verification_code: 'MD-TEST',
    participants: [
      { name: 'Ana', percentage: 50, amountEuros: 10, status: 'ACEPTADA', isOwner: true },
      { name: 'Luis', percentage: 25, amountEuros: 5, status: 'ACEPTADA' },
      { name: 'Eva', percentage: 25, amountEuros: 5, status: 'PENDIENTE' },
    ],
    events: [],
  } as Parameters<typeof generateLegalCustodyPdf>[0])
  assert.ok(bytes.length > 1000)
  if (process.env.PDF_OUT) {
    mkdirSync(process.env.PDF_OUT, { recursive: true })
    writeFileSync(resolve(process.env.PDF_OUT, 'acuerdo.pdf'), bytes)
  }
  const hw = await generateHandwrittenAgreementPdf({
    ticket: { id: 't', number: '79432', serie: '012', fraccion: '04', draw_name: 'Navidad', draw_date: '2026-12-22', ticket_price: 20 },
    verificationCode: 'MD-TEST',
    signers: [],
    events: [],
  })
  assert.ok(hw.length > 1000)
})
