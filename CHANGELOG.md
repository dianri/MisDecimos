# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.37.0 – 1.37.1](docs/changelog/1.37.md) · [1.36.0](docs/changelog/1.36.md) · [1.35.0 – 1.35.1](docs/changelog/1.35.md) · [1.34.0](docs/changelog/1.34.md) · [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.39.0] - 2026-12-08

### Added
- **Repartir a partes iguales:** el propietario desliza su tarjeta a la izquierda y, si el reparto no es igual, todas las participaciones (aceptadas y pendientes) quedan con el mismo %; avisa a quien cambie su parte, queda en el historial y en el PDF y no obliga a volver a firmar.

### Changed
- Las invitaciones pendientes se eliminan deslizando la tarjeta a la izquierda, como las participaciones aceptadas.
- El QR de compartir se ajusta a la altura de la pantalla y se ve siempre entero; las participaciones se eligen en una fila que se desliza en horizontal.

### Fixed
- Al volver desde el detalle se mantienen la pestaña (Participaciones o Premiados) y la posición, aunque antes se haya pulsado la casita.

## [1.38.0] - 2026-12-08

### Added
- **Editar un décimo:** al deslizar a la izquierda, el hueco de Eliminar se divide en Eliminar (arriba) y Editar (abajo) mientras nadie haya aceptado una participación, no esté firmado ni comprobado; se cambian número, serie, fracción, sorteo y número de décimos, y queda en el historial.
- **Compartir paso a paso:** «Participación 1 de N: elige una sola persona en WhatsApp», barra de progreso y marcas «Enviada»; avanza solo a la siguiente.

### Changed
- **Reparto exacto:** todas las participaciones tienen el mismo porcentaje y el propietario se queda, sin mostrarlo, las centésimas sobrantes; al eliminar invitaciones repartiéndolas, dos personas quedan al 50 % / 50 %.

### Fixed
- Ya no se puede enviar por WhatsApp una invitación que otra persona ha reclamado mientras se compartía (p. ej. con el QR): se marca «Reclamada» y se pasa a la siguiente.

