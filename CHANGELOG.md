# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.15.1] - 2026-12-02

### Fixed
- **Comprobación de décimos con el mismo número:** si dos usuarios comprobaban décimos del mismo número en poco tiempo, el segundo veía el premio pero no se guardaba en su décimo ni se enviaban los avisos. Ahora cada comprobación se registra siempre.
- **Durante el sorteo no se registra «sin premio»:** mientras la API indica sorteo en curso, la app avisa de que el sorteo sigue (con el importe provisional si ya lo hay) y no guarda ningún resultado hasta que termina.
- **Si el servicio de resultados falla o tarda,** la comprobación responde en 10 s como máximo con «El servicio de resultados no responde…» en lugar de quedarse esperando o mostrar «sin resultados históricos».

## [1.15.0] - 2026-12-02

### Changed
- **Nuevo dominio de producción `https://www.misdecimos.es`** (`misdecimos.es` redirige a `www`). Los enlaces de invitación, el mensaje para compartir la app, el manifiesto PWA y los metadatos para vistas previas (Open Graph) usan el nuevo dominio. Los enlaces antiguos de `misdecimos.dianrie.com` siguen funcionando porque ese dominio redirige al nuevo.
- **Huella ligada a `misdecimos.es`:** la llave de acceso sirve en el dominio con y sin `www`. Quien la tuviera activada en el dominio anterior debe volver a activarla (también el código de 4 dígitos y los avisos, que se guardan por dominio).
- **Correos de acceso desde `noreply@misdecimos.es`** (configuración de Supabase Auth y Resend).

### Security
- **Cabeceras de seguridad** en todas las rutas: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y `Permissions-Policy` (cámara solo para la propia app).

### Added
- `robots.txt` y enlace canónico.
