# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.21.0] - 2026-12-03

### Changed
- **Una sola lista «Firmas» en Certificación:** sustituye a «Firmas manuscritas registradas» y «Partícipes y firmas», en el lugar de la primera. Empieza por el propietario y muestra a cada persona con su porcentaje, quién firmó, las etiquetas «Manuscrita» y «Certificado» y la miniatura del trazo, que se amplía al pulsarla.

### Fixed
- **Firma manuscrita con la foto del escáner:** ya no pide otra foto si el décimo tiene la que se tomó al escanearlo.
- **Firma con AutoFirma en Android:** dejaba de verificarse («No se pudo verificar la firma») por el formato en que AutoFirma devuelve los certificados en Android. Ahora se leen bien en la app y en el servidor.

## [1.20.0] - 2026-12-03

### Added
- **Varios décimos del mismo número en un solo registro:** al añadir un décimo se indica cuántos se tienen (de 1 a 10). El importe jugado es 20 € por décimo y el premio se multiplica por la cantidad en el servidor. La cantidad no se puede cambiar después.
- **Reparto por décimos:** en «Porcentaje manual» aparecen botones «1 décimo», «2 décimos»… y el porcentaje muestra a cuántos décimos equivale. Las participaciones siguen siendo porcentajes del conjunto; tarjetas, certificación, PDF, avisos y tarjeta de premio indican la cantidad.

### Changed
- **Añadir décimo manual:** sin subtítulo y con el botón «Guardar».
