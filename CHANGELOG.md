# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.34.0](docs/changelog/1.34.md) · [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.35.1] - 2026-12-06

### Changed
- La casita de la cabecera se ve siempre, también en la pantalla principal (allí sube al principio de la lista). Nueva versión 1.0.1 de la app Android (AAB) con el icono a sangre, lista para Google Play.

## [1.35.0] - 2026-12-06

### Changed
- **Reparto solo a partes iguales y una sola vez:** desaparece «Porcentaje manual»; «Repartir mi X %» se oculta mientras haya participaciones y vuelve si se eliminan todas. Un décimo ya comprobado (premiado o no) no se puede compartir; las invitaciones pendientes se pueden seguir aceptando o rechazando.
- **Tarjeta de la lista:** el botón pasa a «Compartido con X» (aceptadas + pendientes) o al texto «No compartido» si se comprobó sin compartir.
- **Rechazos y renuncias:** si alguien rechaza, renuncia o acepta la renuncia que le pides, se crea otra invitación del mismo porcentaje; al eliminar una invitación eliges «Recuperar» o «Repartir a partes iguales». Si tu participación mejora, el Acuerdo te avisa y te deja volver a firmar (sigue contando como firmada y el propietario lo ve).
