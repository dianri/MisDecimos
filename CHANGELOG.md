# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.14.1] - 2026-12-02

### Fixed
- **Registro y uso de la huella más fiables en Android:** el tiempo máximo vuelve a 60 s (Bitwarden puede pedir desbloquear la caja fuerte) y, al reintentar, la app espera medio segundo a que se cierre la petición anterior en lugar de lanzar otra solapada, que Android rechaza.
- **Mensajes de error:** traducidos los errores habituales del gestor de llaves (petición en curso, error del gestor, tipo de llave no admitido, sin llave devuelta) y añadido un *Detalle técnico* bajo el mensaje para diagnosticar los fallos que persistan.

## [1.14.0] - 2026-12-02

### Added
- **Código de 4 dígitos de respaldo** para el bloqueo al abrir: se elige al activar el bloqueo, se puede cambiar desde Perfil y está siempre disponible en la pantalla de bloqueo. Tras 5 intentos fallidos se cierra la sesión. Si la huella no funciona en el dispositivo, el bloqueo puede usarse solo con código.
- **Activación guiada** del bloqueo (código + huella) sin configuraciones a medias, y desactivación verificando con huella o código.

### Fixed
- **Huella en Android con Bitwarden:** el desbloqueo ya no pide una llave concreta, de modo que Chrome consulta a todos los gestores de llaves (antes respondía el de Google con «No hay llaves de acceso disponibles» al abrir una pestaña nueva o la app instalada). Las llaves nuevas se crean como descubribles.
- **Botón de huella bloqueado en «Verificando...»:** ahora siempre se puede pulsar para reintentar, y el botón de activar en Perfil ya no se queda sin responder.
