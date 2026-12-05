/**
 * Bloqueo al abrir con huella y código como opciones independientes (v1.33.0).
 * La huella se activa sin pedir código; el código es opcional. Si se quita uno, el otro sigue.
 * Si falla la huella y no hay código, se recupera el acceso con «Entrar con mi correo».
 */
export type LockFactor = 'biometric' | 'pin'

export interface LockFactors {
  hasBiometric: boolean
  hasPin: boolean
}

export interface LockRemovalPlan {
  clearPin: boolean
  clearCredential: boolean
  /** Ya no queda ningún método: se desactiva el bloqueo por completo. */
  disableLock: boolean
}

/** Qué hay que borrar al desactivar la huella o el código, sin tocar el otro método. */
export function planLockFactorRemoval(factor: LockFactor, state: LockFactors): LockRemovalPlan {
  const remains = factor === 'biometric' ? state.hasPin : state.hasBiometric
  return {
    clearPin: factor === 'pin',
    clearCredential: factor === 'biometric',
    disableLock: !remains,
  }
}

/** Texto del botón de recuperación en la pantalla de bloqueo. */
export const EMAIL_RECOVERY_LABEL = 'Entrar con mi correo'

/** Explicación de la recuperación por correo bajo el botón. */
export const EMAIL_RECOVERY_HINT =
  'Se cerrará la sesión y entrarás con el código que te enviamos por correo. Tus décimos no se pierden.'
