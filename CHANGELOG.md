# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.18.0 – 1.18.5](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.19.0] - 2026-12-03

### Added
- **Sección «Certificar» unificada:** la pestaña Certificación empieza con la foto del décimo y sigue con una única sección «Certificar» (opcional) con la declaración del propietario y dos botones: firma manuscrita o certificado digital. Ambos piden la foto y, si falta, se explica por qué están deshabilitados.
- **Partícipes:** ven la foto que sube el propietario y el botón «Solicitar que el propietario lo firme»; cuando el propietario firma (con cualquiera de los dos métodos) pueden firmar su participación con cualquiera de los dos. La renuncia sigue aparte.

### Changed
- **Al añadir un décimo** se vuelve directamente al listado con un aviso breve «Décimo N añadido», sin la pantalla intermedia.
- **Nuevos textos de certificación** en pantalla y en el PDF: «Certificar el décimo», «tener en propiedad» y «haber compartido las participaciones», «Firma manuscrita del propietario» y el aviso corto «Acuerdo privado: se recomienda certificado digital».
- **Partes iguales:** el interruptor pasa a «¿Te incluye?» (activado por defecto, con aviso al desactivarlo), el desglose muestra «Tú» y «Participaciones», el botón dice «Crear participaciones» y los colores y la tipografía se adaptan al modo oscuro.

## [1.18.6] - 2026-12-03

### Fixed
- **Pedrea completa y oficial en Navidad 2020–2025:** el histórico usa las listas oficiales de SELAE para 2020, 2021, 2022, 2024 y 2025. Ya no hay años sin pedrea, y se corrigen decenas de números de 2024 y 2025 que venían mal en el listado de RTVE. Comprobado con los 100.000 números de cada año, sin ninguna diferencia.
- **El Niño 2020:** la terminación 967, que salió dos veces, ahora cobra dos veces (200 € por décimo, más el reintegro).

