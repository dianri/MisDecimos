# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.30.0] - 2026-12-05

### Changed
- **Nueva pantalla de entrada:** sin recuadro, integrada con el fondo; «Continuar con Google» primero y «Código por correo», que despliega el campo del correo. La casilla de Términos va aparte, debajo, común a los dos métodos.
- **«Entrar con contraseña»** solo aparece en la app de Android (para la revisión de Google Play) o en la web con `?acceso=revisor`.
- **Icono de la app de Android:** fondo oscuro continuo que encaja con la forma del lanzador (antes se veía un cuadrado dentro de otro fondo). Requiere subir el nuevo AAB (versión 1.0.1, código 2).

## [1.29.0] - 2026-12-05

### Changed
- **Invitación más clara:** título «Invitación» con icono de acuerdo, píldora «Participación del X%» bajo el sorteo y solo dos botones, «Rechazar» (pide una segunda pulsación) y «Aceptar».
- **Importe correcto con varios décimos del mismo número:** la invitación calcula la participación sobre el importe total del décimo (antes suponía 20 €).
- **Reparto:** el botón dice «Repartir mi X %», el desglose muestra una línea por participación, el mensaje de WhatsApp lleva solo el enlace (sin código) y en el escáner «Entrada manual» va primero y «Usar código» a su derecha, sin dorado.
