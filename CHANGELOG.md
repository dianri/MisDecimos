# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.17.0](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.18.0] - 2026-12-03

### Added
- **Zoom y linterna en el escáner:** si el móvil lo permite, botones discretos para alternar el zoom (1x / 1.5x / 2x) y encender la linterna. El escáner arranca con un zoom suave de 1.5x para no tener que acercar tanto el décimo.

### Changed
- **Lectura del código de barras más fiable en Android:** usa la cámara trasera principal (no la ultra gran angular ni la macro), alta resolución, autoenfoque continuo y una segunda pasada de lectura a resolución completa de la cámara, que antes se perdía. Solo busca los formatos de décimos e invitaciones y usa el lector nativo del navegador cuando existe. El marco del décimo es más apaisado.

## [1.17.1] - 2026-12-03

### Changed
- **Instalar la app al entrar:** al pulsar «Verificar y entrar» desde el navegador se ofrece instalar la aplicación (botón grande, «Ahora no» para seguir y casilla «No volver a mostrar»). Se elimina el aviso de instalación que aparecía después de iniciar sesión.
- **Pantalla de acceso más limpia:** nuevo subtítulo, aviso del código temporal de 6 dígitos, un solo recuadro verde tras enviarlo y pie solo con Privacidad y Términos.
- **Listado de décimos:** escudo verde (firmado) o gris (sin firmar) junto al número, que abre la certificación; el botón «Compartir» ya no lleva icono.
- **Certificación y firma:** «Certificado Digital (Opcional)», «Validez jurídica plena», declaraciones más breves, botón «Certificar» y botón «Adjuntar o capturar foto» más grande y accesible.
- **Números sin «#»** en la app y en los avisos (solicitud de firma, custodia firmada y renuncia). Escáner: «Entrada manual» y «Apunta al código de barras o QR».

