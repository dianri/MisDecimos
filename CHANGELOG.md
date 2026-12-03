# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.18.0 – 1.18.1](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.18.3] - 2026-12-03

### Changed
- **Simulación de premio identificable:** los avisos y notificaciones push de una simulación siguen llegando a todos los partícipes, pero ahora empiezan por «🧪 Simulación:» y aclaran que no es un premio real.
- **Arranque más ligero:** el escáner de códigos (unos 335 KB) ya no se descarga al abrir la app; se precarga en segundo plano y la cámara se abre igual de rápido. Si no se puede descargar, se muestra un aviso en lugar de fallar.

### Fixed
- El documento que se firma con certificado digital usa siempre la huella actual de la foto del décimo, aunque venga de una firma manuscrita o del escaneo. Se eliminan los avisos de calidad de código pendientes sin cambiar cuándo se recargan los datos.

## [1.18.2] - 2026-12-03

### Security
- **Firmas con certificado digital verificadas en el servidor:** la custodia, la firma y la renuncia firmadas con AutoFirma o con un archivo `.p12` se envían a la nueva Edge Function `verify-signature`, que comprueba la firma, que el documento firmado corresponde a ese décimo, usuario y cuota, y que el certificado lo emite una autoridad admitida (FNMT, ACCV, Izenpe o Firmaprofesional). El nombre, NIF y emisor se toman del certificado y la app ya no puede guardar estas firmas por su cuenta.
