# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.35.0] - 2026-12-06

### Changed
- **Reparto solo a partes iguales y una sola vez:** desaparece «Porcentaje manual»; «Repartir mi X %» se oculta mientras haya participaciones y vuelve si se eliminan todas. Un décimo ya comprobado (premiado o no) no se puede compartir; las invitaciones pendientes se pueden seguir aceptando o rechazando.
- **Tarjeta de la lista:** el botón pasa a «Compartido con X» (aceptadas + pendientes) o al texto «No compartido» si se comprobó sin compartir.
- **Rechazos y renuncias:** si alguien rechaza, renuncia o acepta la renuncia que le pides, se crea otra invitación del mismo porcentaje; al eliminar una invitación eliges «Recuperar» o «Repartir a partes iguales». Si tu participación mejora, el Acuerdo te avisa y te deja volver a firmar (sigue contando como firmada y el propietario lo ve).

## [1.34.0] - 2026-12-05

### Changed
- **Perfil:** nueva fila «Cuenta» (métodos de acceso y Eliminar mi cuenta con su explicación); al volver de cualquier opción, de Historial o de Ayuda, el perfil queda en el mismo punto. El interruptor de avisos se llama «Activar notificaciones».
- **Ayuda y contacto:** textos más claros, nueva respuesta a «¿Qué es Mis Décimos?», formulario «Envía tus dudas o sugerencias» sin textos de ejemplo y «Volver a Mi Perfil». El Historial ya no muestra el subtítulo ni la tarjeta técnica.
- **Lista:** Participaciones muestra «Firmados: X de Y» (acuerdo firmado por ti); la primera vez la primera tarjeta se desliza sola para enseñar los botones; sin huecos claros en las esquinas al deslizar; el código de invitación abre el teclado numérico.
