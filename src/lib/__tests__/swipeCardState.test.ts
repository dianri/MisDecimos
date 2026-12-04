import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SWIPE_ACTION_WIDTH,
  clampSwipeOffset,
  resolveSwipeSnap,
  resolveSwipeRelease,
  detectHorizontalSwipeLock,
  resolveCardTapWithSwipe,
  resolveScannerHaveCodeTransition,
  resolveSwipeRightAction,
} from '../swipeCardState.ts'

test('clampSwipeOffset - limita el desplazamiento entre -SWIPE_ACTION_WIDTH y +SWIPE_ACTION_WIDTH', () => {
  assert.equal(clampSwipeOffset(200), SWIPE_ACTION_WIDTH)
  assert.equal(clampSwipeOffset(-200), -SWIPE_ACTION_WIDTH)
  assert.equal(clampSwipeOffset(40, 0), 40)
  assert.equal(clampSwipeOffset(-30, SWIPE_ACTION_WIDTH), SWIPE_ACTION_WIDTH - 30)
})

test('resolveSwipeSnap - abre a izquierda (Archivar) o derecha (Eliminar) según umbral o cierra', () => {
  const openArchive = resolveSwipeSnap(50)
  assert.equal(openArchive.side, 'left')
  assert.equal(openArchive.snappedOffset, SWIPE_ACTION_WIDTH)

  const openDelete = resolveSwipeSnap(-50)
  assert.equal(openDelete.side, 'right')
  assert.equal(openDelete.snappedOffset, -SWIPE_ACTION_WIDTH)

  const snapClosed = resolveSwipeSnap(20)
  assert.equal(snapClosed.side, null)
  assert.equal(snapClosed.snappedOffset, 0)
})

test('detectHorizontalSwipeLock - no bloquea el scroll vertical y detecta arrastre horizontal', () => {
  assert.equal(detectHorizontalSwipeLock(4, 3), 'undecided')
  assert.equal(detectHorizontalSwipeLock(5, 25), 'vertical')
  assert.equal(detectHorizontalSwipeLock(25, 5), 'horizontal')
})

test('resolveCardTapWithSwipe - cierra la tarjeta abierta en lugar de navegar', () => {
  assert.deepEqual(resolveCardTapWithSwipe('t-1', 't-1'), { action: 'close_swipe' })
  assert.deepEqual(resolveCardTapWithSwipe('t-2', 't-1'), { action: 'navigate' })
  assert.deepEqual(resolveCardTapWithSwipe('t-2', null), { action: 'navigate' })
})

test('resolveScannerHaveCodeTransition - cierra el escáner y abre el modal de reclamación con código limpio', () => {
  assert.deepEqual(resolveScannerHaveCodeTransition(), {
    closeScanner: true,
    openClaimModal: true,
    resetClaimCode: true,
  })
})

test('resolveSwipeRightAction - participación muestra Renunciar (nunca Eliminar) y décimo propio Eliminar', () => {
  assert.equal(resolveSwipeRightAction(true), 'delete')
  assert.equal(resolveSwipeRightAction(false), 'renounce')
})

test('resolveSwipeRelease - posición, velocidad y sin saltar al otro lado si ya estaba abierta', () => {
  const opts = { minOffset: -84, maxOffset: 84 }
  // Lento: decide la posición (umbral a mitad)
  assert.equal(resolveSwipeRelease({ ...opts, offset: -50, velocity: 0 }), -84)
  assert.equal(resolveSwipeRelease({ ...opts, offset: -30, velocity: 0 }), 0)
  assert.equal(resolveSwipeRelease({ ...opts, offset: 50, velocity: 0 }), 84)
  // Rápido y corto: abre igualmente en el sentido del gesto
  assert.equal(resolveSwipeRelease({ ...opts, offset: -25, velocity: -0.8 }), -84)
  assert.equal(resolveSwipeRelease({ ...opts, offset: 25, velocity: 0.8 }), 84)
  // Abierta a la derecha y gesto rápido al contrario: se cierra, no salta a Archivar
  assert.equal(resolveSwipeRelease({ ...opts, offset: -10, velocity: 2, baseOffset: -84 }), 0)
  // Sin acción a la derecha nunca abre hacia ese lado
  assert.equal(resolveSwipeRelease({ minOffset: 0, maxOffset: 84, offset: -60, velocity: -1 }), 0)
  // Velocidad no válida se ignora
  assert.equal(resolveSwipeRelease({ ...opts, offset: -50, velocity: Number.NaN }), -84)
})

test('detectHorizontalSwipeLock - un gesto algo diagonal cuenta como horizontal', () => {
  assert.equal(detectHorizontalSwipeLock(20, 16), 'horizontal')
  assert.equal(detectHorizontalSwipeLock(16, 20), 'vertical')
})

test('isTapRelease - toque sobre el mismo botón sin apenas moverse', async () => {
  const { isTapRelease, TAP_MAX_MOVE_PX } = await import('../swipeCardState.ts')
  const down = { pointerId: 3, x: 100, y: 200 }
  assert.equal(isTapRelease(down, { pointerId: 3, x: 104, y: 203 }), true)
  assert.equal(isTapRelease(down, { pointerId: 3, x: 100 + TAP_MAX_MOVE_PX + 1, y: 200 }), false)
  assert.equal(isTapRelease(down, { pointerId: 4, x: 100, y: 200 }), false)
  assert.equal(isTapRelease(null, { pointerId: 3, x: 100, y: 200 }), false)
})
