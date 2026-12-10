import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SWIPE_HINT_NUDGE_PX,
  SWIPE_HINT_STORAGE_KEY,
  buildSwipeHintSteps,
  hasSeenSwipeHint,
  markSwipeHintSeen,
  shouldShowSwipeHint,
} from '../swipeHint.ts'
import { PROFILE_SCROLL_STORAGE_KEY, saveProfileScroll, takeProfileScroll } from '../profileScrollMemory.ts'
import { buildSignedSummary } from '../listSummaries.ts'
import { HELP_FAQ, HELP_INTRO_TEXT, PROFILE_PATH } from '../supportMessage.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')

function memoryStorage() {
  const map = new Map<string, string>()
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    map,
  }
}

test('pista de deslizamiento: solo una vez por dispositivo y nunca con un modal abierto', () => {
  const base = { alreadySeen: false, cardCount: 2, isLoading: false, isModalOpen: false }
  assert.equal(shouldShowSwipeHint(base), true)
  assert.equal(shouldShowSwipeHint({ ...base, alreadySeen: true }), false)
  assert.equal(shouldShowSwipeHint({ ...base, cardCount: 0 }), false)
  assert.equal(shouldShowSwipeHint({ ...base, isLoading: true }), false)
  assert.equal(shouldShowSwipeHint({ ...base, isModalOpen: true }), false)

  const storage = memoryStorage()
  assert.equal(hasSeenSwipeHint(storage), false)
  markSwipeHintSeen(storage)
  assert.equal(storage.map.get(SWIPE_HINT_STORAGE_KEY), '1')
  assert.equal(hasSeenSwipeHint(storage), true)
  assert.equal(hasSeenSwipeHint(null), true)
})

test('pista de deslizamiento: se mueve a ambos lados y vuelve al centro', () => {
  const steps = buildSwipeHintSteps(true)
  assert.deepEqual(steps.map(([o]) => o), [SWIPE_HINT_NUDGE_PX, 0, -SWIPE_HINT_NUDGE_PX, 0])
  const total = steps.reduce((acc, [, w]) => acc + w, 0)
  // v1.37.0: pista más lenta para que se vea bien
  assert.ok(total >= 4000 && total <= 6000)
  assert.deepEqual(buildSwipeHintSteps(false).map(([o]) => o), [SWIPE_HINT_NUDGE_PX, 0])
})

test('tarjeta deslizable: la capa de color pasa por debajo de las esquinas y la pista se cancela al tocar', () => {
  const src = read('../../components/tickets/SwipeableTicketCard.tsx')
  assert.match(src, /SWIPE_ACTION_WIDTH \+ SWIPE_UNDERLAP_PX/)
  assert.match(src, /justify-end bg-\[#D04848\]/)
  assert.match(src, /addEventListener\('pointerdown', cancel/)
  const page = read('../../pages/TicketsPage.tsx')
  assert.match(page, /playSwipeHint=\{playSwipeHintMotion && index === 0\}/)
  assert.match(page, /prefersReducedMotion\(\)/)
})

test('perfil: recuerda el scroll al salir y lo devuelve una sola vez', () => {
  const storage = memoryStorage()
  saveProfileScroll(812.4, storage)
  assert.equal(storage.map.get(PROFILE_SCROLL_STORAGE_KEY), '812')
  assert.equal(takeProfileScroll(storage), 812)
  assert.equal(takeProfileScroll(storage), null)
  storage.setItem(PROFILE_SCROLL_STORAGE_KEY, 'abc')
  assert.equal(takeProfileScroll(storage), null)
})

test('perfil: fila «Cuenta» con métodos de acceso y eliminar cuenta; sin texto rojo suelto', () => {
  const src = read('../../pages/ProfilePage.tsx')
  assert.match(src, /\{ id: 'cuenta', label: 'Cuenta', icon: UserCog/)
  assert.ok(src.indexOf("id: 'ayuda'") < src.indexOf("id: 'cuenta'"))
  const cuenta = src.slice(src.indexOf("activeSection === 'cuenta'"), src.indexOf("activeSection === 'archivados'"))
  assert.match(cuenta, /Métodos de acceso/)
  // v1.40.0: la eliminación es automática desde la tarjeta AccountDeletionCard.
  assert.match(cuenta, /<AccountDeletionCard/)
  assert.doesNotMatch(src, /isDeleteAccountOpen/)
  assert.match(src, /Activar notificaciones/)
  assert.doesNotMatch(src, /Notificaciones Push de Sorteos y Participaciones/)
})

test('participaciones: «Firmados» cuenta las participaciones con el acuerdo firmado (por el propietario desde v1.41.1)', () => {
  const items = ['a', 'b', 'c', 'd'].map((id) => ({ ticket: { id } })) as never[]
  assert.deepEqual(buildSignedSummary(items, new Set(['a', 'c', 'z'])), {
    signedCount: 2,
    totalCount: 4,
    signedPercent: 50,
  })
  assert.deepEqual(buildSignedSummary([], new Set()), { signedCount: 0, totalCount: 0, signedPercent: 0 })
})

test('ayuda: nuevos textos, sin subtítulo ni aviso y vuelta al perfil', () => {
  const src = read('../../pages/HelpPage.tsx')
  assert.match(src, /Ayuda y contacto<\/h1>/)
  assert.doesNotMatch(src, /Preguntas frecuentes y contacto/)
  assert.doesNotMatch(src, /USAGE_DISCLAIMER/)
  assert.match(src, /\{HELP_INTRO_TEXT\}/)
  assert.match(src, /Envía tus dudas o sugerencias<\/h2>/)
  assert.match(src, /<legend className="sr-only">Tipo de mensaje<\/legend>/)
  assert.doesNotMatch(src, /placeholder="Resume tu mensaje/)
  assert.doesNotMatch(src, /placeholder="Cuéntame tu duda/)
  assert.match(src, /href=\{session \? PROFILE_PATH : '\/'\}/)
  assert.equal(PROFILE_PATH, '/perfil')
  assert.match(HELP_INTRO_TEXT, /^Consulta primero las preguntas frecuentes/)
  assert.match(HELP_FAQ[0].answer, /^Es una herramienta gratuita de organización/)
})

test('historial sin subtítulo ni tarjeta de PostgreSQL; código de invitación con teclado numérico', () => {
  const audit = read('../../pages/AuditPage.tsx')
  assert.doesNotMatch(audit, /Registro inmutable de operaciones/)
  assert.doesNotMatch(audit, /Garantía de Integridad/)
  const claim = read('../../components/tickets/InviteClaimModal.tsx')
  assert.match(claim, /inputMode="numeric"/)
})
