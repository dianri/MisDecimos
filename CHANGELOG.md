# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.15.0] - 2026-12-02

### Changed
- **Nuevo dominio de producción `https://www.misdecimos.es`** (`misdecimos.es` redirige a `www`). Los enlaces de invitación, el mensaje para compartir la app, el manifiesto PWA y los metadatos para vistas previas (Open Graph) usan el nuevo dominio. Los enlaces antiguos de `misdecimos.dianrie.com` siguen funcionando porque ese dominio redirige al nuevo.
- **Huella ligada a `misdecimos.es`:** la llave de acceso sirve en el dominio con y sin `www`. Quien la tuviera activada en el dominio anterior debe volver a activarla (también el código de 4 dígitos y los avisos, que se guardan por dominio).
- **Correos de acceso desde `noreply@misdecimos.es`** (configuración de Supabase Auth y Resend).

### Security
- **Cabeceras de seguridad** en todas las rutas: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` y `Permissions-Policy` (cámara solo para la propia app).

### Added
- `robots.txt` y enlace canónico.

## [1.14.3] - 2026-12-02

### Security
- **Datos críticos protegidos frente a escrituras directas:** ya no es posible, saltándose la app, cambiar el importe del premio, el estado o los datos del sorteo de un décimo, subirse el porcentaje (ni depositario ni partícipe), añadirse a un décimo ajeno o crear invitaciones que desborden el 100 %. Solo las acciones de la app, a través del servidor, modifican esos datos.
- **Cobro del depositario por el servidor:** «Marcar cobrado» pasa por una función del servidor que valida permisos y deja registro en la auditoría.

### Fixed
- **Importes que cuadran al céntimo:** al repartir en partes iguales ya no aparecen 20,01 € sobre un décimo de 20 €; los partícipes redondean a la baja y el depositario absorbe el resto, igual en listado, detalle, Premios y avisos (que ahora muestran importes en formato español).
- **«Marcar cobrado» pide confirmación** antes de aplicarse.
- **Alertas de décimos eliminados:** se marcan como «Décimo eliminado · Sin acceso» y las solicitudes de renuncia ya resueltas dejan de mostrar «Aceptar / Rechazar».
- **Erratas:** «2 Invitaciónes» y «cancelar todas las 1 invitaciones pendientes».
