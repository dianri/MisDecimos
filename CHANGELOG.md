# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.21.0 – 1.21.2](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.21.4] - 2026-12-04

### Added
- **Entorno de pre-producción preparado:** proyecto Supabase de staging con el mismo esquema y Edge Functions que producción, usado por las previews de Vercel y por `https://dev.misdecimos.es` (rama `develop`). El flujo de trabajo actual no cambia.

### Fixed
- **La app funciona contra cualquiera de los dos Supabase:** la CSP admite el de staging, y los avisos push y la validación de la foto de perfil usan la URL del propio proyecto en lugar de la de producción escrita a mano.

## [1.21.3] - 2026-12-04

### Fixed
- **Deslizar tarjetas (décimos y participaciones):** el gesto funciona aunque el dedo empiece sobre un botón de la tarjeta, un deslizamiento rápido o algo diagonal ya abre la acción, y la tarjeta no se vuelve a cerrar sola al soltar. Así «Eliminar», «Archivar» y «Renunciar» responden a la primera.
