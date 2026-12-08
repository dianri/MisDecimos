import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAppSharePayload,
  buildWhatsAppShareMessage,
  buildWhatsAppShareUrl,
} from '../shareHelper.ts'

test('buildWhatsAppShareMessage - genera mensaje con porcentaje, décimo y URL, sin código de 6 dígitos', () => {
  const message = buildWhatsAppShareMessage({
    percentage: 20,
    ticketNumber: '87671',
    drawName: 'Sorteo Extraordinario de Navidad',
    shortCode: '481920',
    shareUrl: 'https://www.misdecimos.es/invite/8f5a6b7c-1234-5678-90ab-cdef12345678',
  })

  // Validar contenidos esenciales
  assert.ok(message.includes('20%'), 'Debe incluir el porcentaje del 20%')
  assert.ok(message.includes('87671'), 'Debe incluir el número del décimo')
  assert.ok(message.includes('para el Sorteo de Navidad.'), 'Nombre del sorteo abreviado')
  assert.ok(!message.includes('481920'), 'No debe incluir el código de 6 dígitos (confundía)')
  assert.ok(message.startsWith('\u{1F384} ¡Hola! Te he pasado una participación del 20% del décimo 87671'))
  assert.ok(message.includes('Confírmala aquí:'))
  assert.ok(!message.includes('Reclama tu cuota'))
  assert.ok(
    message.includes('https://www.misdecimos.es/invite/8f5a6b7c-1234-5678-90ab-cdef12345678'),
    'Debe incluir la URL completa de invitación'
  )

  // Validar ausencia total de caracteres de reemplazo corruptos \uFFFD
  assert.equal(message.includes('\uFFFD'), false, 'No debe contener el carácter de reemplazo corrupto \uFFFD')
  assert.equal(message.includes('\u{FFFD}'), false, 'No debe contener secuencias malformadas')

  // Validar presencia de emojis oficiales restaurados
  assert.ok(message.includes('\u{1F384}'), 'Debe contener el emoji del árbol 🎄')
  assert.ok(!message.includes('\u{1F511}'), 'Sin el emoji de llave 🔑: ya no hay código')
  assert.ok(message.includes('\u{1F449}'), 'Debe contener el emoji indicador 👉 (\u{1F449})')
})

test('buildWhatsAppShareMessage - maneja valores opcionales o nulos de forma limpia', () => {
  const message = buildWhatsAppShareMessage({
    percentage: 50,
    ticketNumber: null,
    drawName: null,
    shortCode: '123456',
    shareUrl: 'https://www.misdecimos.es/invite/token-abc',
  })

  assert.ok(!message.includes('null'), 'No debe renderizar "null"')
  assert.ok(!message.includes('undefined'), 'No debe renderizar "undefined"')
  assert.ok(message.includes('50%'))
  assert.ok(message.includes('para el sorteo.'))
  assert.ok(!message.includes('123456'))
  assert.ok(message.includes('https://www.misdecimos.es/invite/token-abc'))
  assert.equal(message.includes('\uFFFD'), false)
  assert.ok(message.includes('\u{1F384}'))
  assert.ok(message.includes('\u{1F449}'))
})

test('buildWhatsAppShareUrl - codifica limpiamente y permite decodificación exacta preservando emojis', () => {
  const originalMessage = buildWhatsAppShareMessage({
    percentage: 15,
    ticketNumber: '04930',
    drawName: 'El Niño',
    shortCode: '992014',
    shareUrl: 'https://www.misdecimos.es/invite/test-token',
  })

  const url = buildWhatsAppShareUrl(originalMessage)

  assert.ok(url.startsWith('https://api.whatsapp.com/send?text='), 'Debe apuntar al endpoint oficial api.whatsapp.com')

  // Extraer el parámetro text y decodificar
  const encodedText = url.replace('https://api.whatsapp.com/send?text=', '')
  const decodedText = decodeURIComponent(encodedText)

  assert.equal(decodedText, originalMessage, 'La decodificación debe ser exactamente idéntica al mensaje original')
  assert.equal(decodedText.includes('\uFFFD'), false, 'El texto decodificado no debe tener caracteres corruptos')
  assert.ok(decodedText.includes('\u{1F384}'), 'Debe conservar el emoji 🎄')
  assert.ok(decodedText.includes('\u{1F449}'), 'Debe conservar el emoji 👉')
})

test('buildAppSharePayload - devuelve URL canonica, sin caracter corrupto y clipboardText completo', () => {
  const payload = buildAppSharePayload()

  assert.equal(payload.title, 'Mis Décimos')
  assert.equal(payload.text, '\u{1F384} Estas Navidades, organiza, comparte y comprueba tu lotería sin líos en Mis Décimos.')
  assert.equal(payload.clipboardText, `${payload.text} https://www.misdecimos.es/`)
  assert.equal(payload.url, 'https://www.misdecimos.es')
  assert.equal(payload.text.includes('\uFFFD'), false)
  assert.equal(payload.clipboardText.includes('\uFFFD'), false)
  assert.ok(payload.text.length > 10)
  assert.ok(payload.clipboardText.includes(payload.text))
  assert.ok(payload.clipboardText.includes('https://www.misdecimos.es'))
})

test('shortDrawName - abrevia los sorteos extraordinarios', async () => {
  const { shortDrawName } = await import('../shareHelper.ts')
  assert.equal(shortDrawName('Sorteo Extraordinario de Navidad 2026'), 'Sorteo de Navidad 2026')
  assert.equal(shortDrawName('Sorteo Extraordinario del Niño 2027'), 'Sorteo del Niño 2027')
  assert.equal(shortDrawName('Sorteo Ordinario 098 (2026)'), 'Sorteo Ordinario 098 (2026)')
  assert.equal(shortDrawName(null), 'el sorteo')
})
