# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.18.0](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.18.2] - 2026-12-03

### Security
- **Firmas con certificado digital verificadas en el servidor:** la custodia, la firma y la renuncia firmadas con AutoFirma o con un archivo `.p12` se envían a la nueva Edge Function `verify-signature`, que comprueba la firma, que el documento firmado corresponde a ese décimo, usuario y cuota, y que el certificado lo emite una autoridad admitida (FNMT, ACCV, Izenpe o Firmaprofesional). El nombre, NIF y emisor se toman del certificado y la app ya no puede guardar estas firmas por su cuenta.

## [1.18.1] - 2026-12-03

### Security
- **Perfiles privados:** cada usuario solo ve el nombre y la foto de quienes comparten décimo con él; el correo y el teléfono solo los ve su titular. El perfil propio solo admite cambios validados (nombre sin `<` `>`, teléfono, foto subida desde la app o de Google).
- **Sin escrituras sobrantes desde la app:** la auditoría y los avisos los crea solo el servidor; de un aviso solo se puede marcar «leído». Se corrige un permiso que dejaba añadir notas a décimos ajenos y se valida en el servidor el tamaño y formato de firmas manuscritas, certificaciones, eventos legales, etiquetas y datos del décimo.
- **Navegador más protegido:** política de seguridad de contenido (CSP) que solo permite scripts propios y conexiones con Supabase; las notificaciones push solo abren páginas de la propia app y el relé de AutoFirma rechaza envíos de más de 64 KB.
