# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.39.0 – 1.39.2](docs/changelog/1.39.md) · [1.38.0](docs/changelog/1.38.md) · [1.37.0 – 1.37.1](docs/changelog/1.37.md) · [1.36.0](docs/changelog/1.36.md) · [1.35.0 – 1.35.1](docs/changelog/1.35.md) · [1.34.0](docs/changelog/1.34.md) · [1.33.0](docs/changelog/1.33.md) · [1.32.0](docs/changelog/1.32.md) · [1.31.0](docs/changelog/1.31.md) · [1.30.0 – 1.30.1](docs/changelog/1.30.md) · [1.29.0](docs/changelog/1.29.md) · [1.28.0](docs/changelog/1.28.md) · [1.27.0](docs/changelog/1.27.md) · [1.26.0](docs/changelog/1.26.md) · [1.25.0 – 1.25.2](docs/changelog/1.25.md) · [1.23.0 – 1.24.1](docs/changelog/1.23.md) · [1.22.0 – 1.22.2](docs/changelog/1.22.md) · [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.41.0] - 2026-12-10

### Added
- Las tarjetas de Décimos, Participaciones y Premiados muestran abajo, en una línea con «…», las notas privadas del usuario cuando las tiene.
- Quien ya tenía sesión debe aceptar los nuevos Términos y Condiciones antes de seguir usando la app (o cerrar sesión si no los acepta).

### Changed
- Nuevos textos de los Términos y Condiciones y de la Política de Privacidad (versión 2026-12-v3), publicados tal cual los redactó el propietario.

## [1.40.0] - 2026-12-09

### Added
- Eliminar la cuenta desde Perfil → Cuenta, sin escribir al administrador: se confirma escribiendo ELIMINAR y se elimina al momento si no hay décimos compartidos pendientes.
- Si hay un décimo compartido sin sortear o con premio sin repartir, la eliminación se aplaza (protege a las demás partes), se puede cancelar y se completa sola cada noche cuando termina; las demás personas reciben avisos al pedirla, al cancelarla y al completarse.
- Los décimos compartidos conservan el nombre, la participación, las firmas y el acuerdo; correo y teléfono quedan bloqueados 5 años solo para requerimientos legales y después se purgan automáticamente.

### Changed
- Política de Privacidad y página /eliminar-cuenta actualizadas (versión 2026-12-v2).
