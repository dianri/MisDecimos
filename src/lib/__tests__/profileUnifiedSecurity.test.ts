import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EMAIL_RECOVERY_LABEL,
  planLockFactorRemoval,
} from '../securityLockOptions.ts'

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')

describe('Bloqueo: huella y código independientes (v1.33.0)', () => {
  it('quitar la huella con código conserva el bloqueo con código', () => {
    assert.deepEqual(planLockFactorRemoval('biometric', { hasBiometric: true, hasPin: true }), {
      clearPin: false,
      clearCredential: true,
      disableLock: false,
    })
  })

  it('quitar el código con huella conserva la huella', () => {
    assert.deepEqual(planLockFactorRemoval('pin', { hasBiometric: true, hasPin: true }), {
      clearPin: true,
      clearCredential: false,
      disableLock: false,
    })
  })

  it('quitar el único método desactiva el bloqueo', () => {
    assert.equal(planLockFactorRemoval('biometric', { hasBiometric: true, hasPin: false }).disableLock, true)
    assert.equal(planLockFactorRemoval('pin', { hasBiometric: false, hasPin: true }).disableLock, true)
  })

  it('activar la huella no pide código y la pantalla de bloqueo ofrece entrar con el correo', () => {
    const modal = read('src/components/auth/SecurityLockSetupModal.tsx')
    assert.ok(modal.includes("mode === 'enableBiometric'\n      ? 'biometric'"))
    assert.ok(!modal.includes('Usar solo el código'))
    assert.ok(!modal.includes('pendingRecord'))
    const lock = read('src/components/auth/BiometricLockScreen.tsx')
    assert.ok(lock.includes('EMAIL_RECOVERY_LABEL'))
    assert.equal(EMAIL_RECOVERY_LABEL, 'Entrar con mi correo')
    assert.ok(!lock.includes('he olvidado el código'))
  })
})

describe('Perfil unificado (v1.33.0)', () => {
  const profile = read('src/pages/ProfilePage.tsx')

  it('un único menú con las filas de la captura más Seguridad', () => {
    for (const label of [
      "'Datos personales'",
      "'Notificaciones y dispositivo'",
      "'Seguridad'",
      "'Historial de movimientos'",
      '`Décimos archivados (${archivedTickets.length})`',
      "'Ayuda y contacto'",
    ]) {
      assert.ok(profile.includes(label), `Falta la fila ${label}`)
    }
    assert.ok(profile.includes('divide-y divide-black/[0.06]'))
  })

  it('sin las descripciones secundarias que se pidió quitar', () => {
    assert.ok(!profile.includes('Visible para tus amigos'))
    assert.ok(!profile.includes('Elige el modo visual'))
    assert.ok(!profile.includes('Centro de Auditoría'))
  })

  it('Cerrar sesión, Eliminar mi cuenta y Términos al final; Atrás de Android vuelve al menú', () => {
    const signOut = profile.indexOf("'Cerrar sesión'")
    const deleteAccount = profile.indexOf('Eliminar mi cuenta')
    const terms = profile.indexOf('Términos y Condiciones de uso')
    assert.ok(signOut > 0 && deleteAccount > signOut && terms > deleteAccount)
    assert.ok(profile.includes("modalKey: 'profile-section'"))
  })
})

describe('Casita de inicio en la cabecera (v1.33.0)', () => {
  it('solo aparece fuera de la pantalla principal', () => {
    const shell = read('src/components/layout/AppShell.tsx')
    assert.ok(shell.includes("const showHomeButton = activeTab !== 'billetes' || Boolean(selectedTicketId)"))
    assert.ok(shell.includes('aria-label="Volver al inicio"'))
    assert.ok(shell.indexOf('aria-label="Volver al inicio"') < shell.indexOf('aria-label="Compartir aplicación"'))
  })
})

describe('Tipografía unificada (v1.33.0)', () => {
  it('los formularios y el reparto usan la letra de la app con cifras de ancho fijo', () => {
    for (const path of [
      'src/components/tickets/TicketFormModal.tsx',
      'src/components/tickets/CreateParticipationSheet.tsx',
      'src/components/tickets/OwnershipBreakdownCard.tsx',
    ]) {
      assert.ok(!read(path).includes('font-mono'), `${path} no debe usar font-mono`)
    }
  })
})
