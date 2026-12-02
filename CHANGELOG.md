# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.10 – 1.12.1](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.13.0] - 2026-12-02

### Added
- **Avisos al comprobar un décimo:** también cuando sale sin premio (`PRIZE_CHECKED`) y como corrección si antes figuraba premiado. Los reciben, sin duplicados, los partícipes aceptados, el depositario y quien comprueba, y solo en la primera comprobación o cuando cambia el resultado.

### Security
- **`send-push`** solo acepta envíos del trigger de notificaciones (secreto en Supabase Vault) o de `service_role`; ya no se pueden mandar push arbitrarios con la clave anónima.
- **Comprobación de premios:** el importe solo lo registra `check-prizes` con `service_role`; los usuarios ya no pueden ejecutar `record_ticket_prize_check` directamente.
- **Notificaciones:** la política `notifications_insert` deja de aceptar cualquier destinatario. Los avisos de firma de custodia y la solicitud de firma pasan a las RPC `notify_custody_signed` y `request_custody_signature`, que validan la relación con el décimo (inserción directa de esos dos tipos admitida temporalmente para apps sin actualizar).

## [1.12.2] - 2026-12-02

### Changed
- **Normas de trabajo (`AGENTS.md` y flujos):** ramas `feat/` y `fix/` (antes `feature/`); los agentes en la nube siguen el mismo flujo que los locales; eliminadas las reglas multi-agente.
- **Base de datos:** el backup previo con `npm run db:backup` pasa a ser recomendado (suspensión temporal); en su lugar, cada migración debe registrarse en Supabase con el nombre de su archivo e incluir en `-- ROLLBACK:` la definición anterior de lo que sustituye. Nuevo procedimiento para revertir una funcionalidad y checklist de seguridad del backend.
- **Documentación:** corregida la fuente de resultados de lotería (histórico embebido + API de El País, sin respaldo `loteriasapi.com`); `STATUS.md` actualizado hasta la v1.12 con los pendientes de seguridad; CHANGELOG reducido a las dos últimas versiones, con el historial movido a `docs/changelog/`.
