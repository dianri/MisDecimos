# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.10 – 1.12.0](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.12.2] - 2026-12-02

### Changed
- **Normas de trabajo (`AGENTS.md` y flujos):** ramas `feat/` y `fix/` (antes `feature/`); los agentes en la nube siguen el mismo flujo que los locales; eliminadas las reglas multi-agente.
- **Base de datos:** el backup previo con `npm run db:backup` pasa a ser recomendado (suspensión temporal); en su lugar, cada migración debe registrarse en Supabase con el nombre de su archivo e incluir en `-- ROLLBACK:` la definición anterior de lo que sustituye. Nuevo procedimiento para revertir una funcionalidad y checklist de seguridad del backend.
- **Documentación:** corregida la fuente de resultados de lotería (histórico embebido + API de El País, sin respaldo `loteriasapi.com`); `STATUS.md` actualizado hasta la v1.12 con los pendientes de seguridad; CHANGELOG reducido a las dos últimas versiones, con el historial movido a `docs/changelog/`.

## [1.12.1] - 2026-12-01

### Fixed
- **Compatibilidad WebAuthn en Android con Bitwarden, Credential Manager y gesto de usuario (`biometricLockHelper.ts`, `BiometricLockScreen.tsx`, `ProfilePage.tsx`):**
  - Eliminado `transports: ['internal']` de `allowCredentials` en `buildVerifyCredentialOptions` / `verifyDeviceBiometric` para evitar el error *«No hay llaves de acceso»* cuando la credencial se guarda en Bitwarden o en el Gestor de contraseñas de Google.
  - Garantizada la construcción síncrona de opciones e invocación de `navigator.credentials.create` / `.get` en el mismo tick síncrono del `onClick` (preservando *Transient User Activation* en PWA Android), omitiendo `rp.id` en `localhost`.
  - Añadido `AbortController` global (`prepareWebAuthnAbortSignal`, `abortActiveWebAuthnRequest`) y timeout de seguridad de `15 000 ms` en `BiometricLockScreen.tsx` junto con `mapWebAuthnErrorMessage` e `isWebAuthnNotAllowedError` para evitar bloqueos en *"Verificando..."*.
- **Tests y documentación:** ampliado `src/lib/__tests__/biometricLockHelper.test.ts` y actualizados `docs/ARCHITECTURE.md` y `docs/SCREENS_GUIDE.md`.
