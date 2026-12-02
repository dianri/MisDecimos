# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.14.2] - 2026-12-02

### Fixed
- **Mensaje para Android sin servicio de llaves activo (`NotReadableError`):** en lugar del error genérico, explica cómo solucionarlo: en Ajustes, buscar «autocompletado» o «servicio preferido» y elegir Google o el gestor instalado (por ejemplo, Bitwarden con el autocompletado activado). Ocurre, por ejemplo, tras desinstalar un gestor o migrar apps desde otro móvil.

## [1.14.1] - 2026-12-02

### Fixed
- **Registro y uso de la huella más fiables en Android:** el tiempo máximo vuelve a 60 s (Bitwarden puede pedir desbloquear la caja fuerte) y, al reintentar, la app espera medio segundo a que se cierre la petición anterior en lugar de lanzar otra solapada, que Android rechaza.
- **Mensajes de error:** traducidos los errores habituales del gestor de llaves (petición en curso, error del gestor, tipo de llave no admitido, sin llave devuelta) y añadido un *Detalle técnico* bajo el mensaje para diagnosticar los fallos que persistan.
