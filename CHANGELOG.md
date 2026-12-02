# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.15.3] - 2026-12-02

### Changed
- **Carga inicial más rápida:** la pestaña de certificación legal (con las librerías de PDF y certificados) se descarga solo al abrirla. El fichero principal pasa de 1,2 MB a 414 KB (105 KB comprimido) y sigue disponible sin conexión.
- **`npm run lint` vuelve a funcionar** con ESLint 9 (TypeScript y React Hooks) y 0 errores.

## [1.15.2] - 2026-12-02

### Security
- **Anexo legal protegido:** el servidor valida cada evento legal y cada firma manuscrita. Solo el depositario registra la custodia; un partícipe solo puede firmar, aceptar o renunciar sobre su propia participación, y el porcentaje, el importe y la fecha los fija el servidor (no se pueden alterar ni antedatar).
- **Certificaciones y firmas inmutables:** ya no se pueden borrar desde la app (tampoco se usaba esa opción).
- **Sin acceso sin sesión:** las funciones del servidor ya no se pueden invocar sin iniciar sesión, y las internas (auditoría, triggers) no se pueden llamar desde fuera.
- **Retirados los permisos temporales** para versiones antiguas de la app: crear avisos de firma para otros usuarios y cambiar el estado del décimo al marcar el cobro. Ambas cosas se hacen ya solo a través del servidor.
