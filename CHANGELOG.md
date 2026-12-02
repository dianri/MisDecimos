# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.14.0] - 2026-12-02

### Added
- **Código de 4 dígitos de respaldo** para el bloqueo al abrir: se elige al activar el bloqueo, se puede cambiar desde Perfil y está siempre disponible en la pantalla de bloqueo. Tras 5 intentos fallidos se cierra la sesión. Si la huella no funciona en el dispositivo, el bloqueo puede usarse solo con código.
- **Activación guiada** del bloqueo (código + huella) sin configuraciones a medias, y desactivación verificando con huella o código.

### Fixed
- **Huella en Android con Bitwarden:** el desbloqueo ya no pide una llave concreta, de modo que Chrome consulta a todos los gestores de llaves (antes respondía el de Google con «No hay llaves de acceso disponibles» al abrir una pestaña nueva o la app instalada). Las llaves nuevas se crean como descubribles.
- **Botón de huella bloqueado en «Verificando...»:** ahora siempre se puede pulsar para reintentar, y el botón de activar en Perfil ya no se queda sin responder.

## [1.13.0] - 2026-12-02

### Added
- **Avisos al comprobar un décimo:** también cuando sale sin premio (`PRIZE_CHECKED`) y como corrección si antes figuraba premiado. Los reciben, sin duplicados, los partícipes aceptados, el depositario y quien comprueba, y solo en la primera comprobación o cuando cambia el resultado.

### Security
- **`send-push`** solo acepta envíos del trigger de notificaciones (secreto en Supabase Vault) o de `service_role`; ya no se pueden mandar push arbitrarios con la clave anónima.
- **Comprobación de premios:** el importe solo lo registra `check-prizes` con `service_role`; los usuarios ya no pueden ejecutar `record_ticket_prize_check` directamente.
- **Notificaciones:** la política `notifications_insert` deja de aceptar cualquier destinatario. Los avisos de firma de custodia y la solicitud de firma pasan a las RPC `notify_custody_signed` y `request_custody_signature`, que validan la relación con el décimo (inserción directa de esos dos tipos admitida temporalmente para apps sin actualizar).
