/**
 * Dominio de producción de MisDecimos (fuente única para el cliente).
 *
 * - Dominio principal: https://www.misdecimos.es (misdecimos.es redirige a www en Vercel).
 * - Dominio anterior: misdecimos.dianrie.com (redirige al nuevo; los enlaces antiguos
 *   siguen funcionando porque las rutas se conservan).
 */
export const APP_PUBLIC_ORIGIN = 'https://www.misdecimos.es'

/** Dominio registrable: es el rpId de las llaves de acceso (válido en el apex y en www). */
export const APP_REGISTRABLE_DOMAIN = 'misdecimos.es'

/** Dominio anterior, solo para reconocer enlaces antiguos. No usar para generar URLs. */
export const LEGACY_APP_HOSTNAME = 'misdecimos.dianrie.com'

/**
 * rpId de WebAuthn para un hostname:
 * - localhost (desarrollo): sin rpId explícito.
 * - misdecimos.es o cualquier subdominio: el dominio registrable, para que la misma
 *   llave sirva en https://misdecimos.es y en https://www.misdecimos.es.
 * - Cualquier otro host (previews de Vercel, dominio anterior): el propio hostname.
 */
export function resolveWebAuthnRpId(hostname?: string): string | undefined {
  const host = hostname?.trim().toLowerCase()
  if (!host || host === 'localhost') return undefined
  if (host === APP_REGISTRABLE_DOMAIN || host.endsWith(`.${APP_REGISTRABLE_DOMAIN}`)) {
    return APP_REGISTRABLE_DOMAIN
  }
  return host
}
