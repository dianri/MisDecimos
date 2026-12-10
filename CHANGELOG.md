# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.41.0 – 1.41.2](docs/changelog/1.41.md) · [1.40.0](docs/changelog/1.40.md) · [1.39.0 – 1.39.2](docs/changelog/1.39.md) · [1.38.0](docs/changelog/1.38.md) · [1.37.0 – 1.37.1](docs/changelog/1.37.md) · [1.36.0](docs/changelog/1.36.md) · [1.35.0 – 1.35.1](docs/changelog/1.35.md) · [1.34.0](docs/changelog/1.34.md) · [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.42.0] - 2026-12-10

### Changed
- En el reparto, las participaciones aceptadas muestran siempre el nombre real del partícipe, sin poder cambiarlo; es el que aparece en «Acuerdo» y en el PDF.
- Lo que antes era el «nombre» que ponía el propietario pasa a ser una nota privada («Nota: …», con el lápiz) debajo del nombre, que solo ve él. En las invitaciones pendientes sigue sirviendo de nombre provisional, y los nombres ya puestos se han conservado como notas.

### Security
- Esas notas se guardan aparte y solo puede leerlas el propietario del décimo; los demás partícipes ya no pueden consultarlas.

## [1.41.3] - 2026-12-10

### Fixed
- Al abrir la app o volver a la lista, «Jugado» ya no aparece primero redondeado (70 €) para cambiar segundos después al importe exacto (69,98 €): se muestra el correcto desde el principio.
