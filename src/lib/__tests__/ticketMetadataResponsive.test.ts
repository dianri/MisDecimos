import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

test('TicketDetailPage - cabecera limpia Detalles sin tarjeta redundante ni fila FECHA SORTEO / ORIGEN', () => {
  const detailSource = readFileSync(
    resolve(process.cwd(), 'src/pages/TicketDetailPage.tsx'),
    'utf8'
  )

  assert.ok(
    detailSource.includes("Detalles: {String(ticket.number).padStart(5, '0')}"),
    'La cabecera debe mostrar Detalles: XXXXX con 5 dígitos'
  )
  assert.ok(
    !detailSource.includes('RealisticTicketCard'),
    'TicketDetailPage no debe renderizar RealisticTicketCard redundante'
  )
  assert.ok(
    !detailSource.includes('FECHA SORTEO:'),
    'TicketDetailPage no debe mostrar la fila inferior FECHA SORTEO / ORIGEN'
  )
})

test('RealisticTicketCard - SERIE y FRACCIÓN mantienen whitespace-nowrap y alineación limpia en móviles estrechos', () => {
  const cardSource = readFileSync(
    resolve(process.cwd(), 'src/components/tickets/RealisticTicketCard.tsx'),
    'utf8'
  )

  assert.ok(
    cardSource.includes('flex flex-wrap items-center justify-center gap-x-3 gap-y-1 mt-2 text-xs tabular-nums'),
    'El contenedor de SERIE y FRACCIÓN debe usar flex-wrap centrado'
  )
  assert.ok(
    cardSource.includes('<span className="whitespace-nowrap">\n                    SERIE:'),
    'SERIE debe llevar whitespace-nowrap'
  )
  assert.ok(
    cardSource.includes('<span className="whitespace-nowrap">\n                    FRACCIÓN:'),
    'FRACCIÓN debe llevar whitespace-nowrap'
  )
})
