# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.21.0](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.21.2] - 2026-12-04

### Changed
- **Firmas en tiempo real:** la ficha del décimo se actualiza sola cuando alguien firma (manuscrita o con certificado), sin recargar.
- **Certificación:** «Certificado digital» pasa a la izquierda y «Firma manuscrita» a la derecha. La declaración («Declaro bajo mi responsabilidad…» / «Confirmo mi participación…») solo aparece cuando ya has firmado.
- **Firma manuscrita sin casilla:** el texto que se firma se muestra antes del trazo («Al firmar declaras») y firmar basta, igual que con certificado.
- **Añadir décimo:** el selector de cantidad va a la izquierda con su título y explicación alineados a su lado.

## [1.21.1] - 2026-12-03

### Fixed
- **AutoFirma en Android («Message digest doesn't match»):** el servidor acepta las variantes con que AutoFirma Android codifica el mismo documento (base64 recibido, Latin-1, contenido embebido) y registra un diagnóstico sin datos personales si aun así no coincide. Una firma que lleve dentro otro documento se rechaza.
- **Escudos en Reparto:** el escudo junto a «ACEPTADA» solo aparece si esa persona ha firmado (manuscrita o con certificado).
- **«Aceptar y devolver» con participación firmada con certificado:** en lugar de un error, explica que hay que firmar la renuncia y abre la firma electrónica.

### Changed
- **Foto del décimo:** se quita la huella SHA-256 de la cabecera.
