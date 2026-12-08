# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.35.0 – 1.35.1](docs/changelog/1.35.md) · [1.34.0](docs/changelog/1.34.md) · [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.37.0] - 2026-12-08

### Changed
- **Mensajes al compartir:** WhatsApp envía «🎄 ¡Hola! Te he pasado una participación del X % del décimo N para el Sorteo de Navidad 2026. 👉 Confírmala aquí: …»; compartir la app usa el texto navideño nuevo y la vista previa muestra el icono negro pequeño en vez del logo grande.
- **Diseño:** si no tienes décimos propios, la app abre en «Participaciones»; cada partícipe tiene su color en el donut, la leyenda y el aro del avatar; sin franjas laterales en sus tarjetas; la pista de deslizar es más lenta.

## [1.36.0] - 2026-12-06

### Changed
- **Ya no hay que volver a firmar:** si una participación aumenta por un reparto (por ejemplo, tras eliminar una invitación rechazada), la firma existente sigue valiendo; desaparece el aviso «Volver a firmar» para el partícipe y el propietario, y el servidor vuelve a admitir una sola firma por participación.
- **Documento del acuerdo:** el anexo cronológico del PDF recoge los rechazos, las invitaciones eliminadas y los repartos a partes iguales; el cuadro de firmas muestra el porcentaje actual.
- **Lista de décimos:** el mismo escudo dorado para la firma táctil y para el certificado digital.
