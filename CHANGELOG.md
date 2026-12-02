# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.16.0] - 2026-12-02

### Added
- **Fuente de respaldo para el sorteo:** si la API de El País falla o sigue sin datos 30 minutos después de empezar el sorteo, los resultados se toman del listado que publica NumerosLoteriaNavidad a partir de RTVE. Se descarga una vez en el servidor y se guarda como resultado provisional; si El País vuelve a responder, se contrasta y se corrige (con aviso solo si cambia).
- **Comprobación externa como último recurso:** solo si fallan las dos fuentes, la app ofrece comprobar el décimo en RTVE o El Mundo.
- **El Niño 2026** en el histórico (ya no hace falta la API para comprobarlo).

### Fixed
- **Histórico de premios corregido** con los listados reales: los premios menores ahora se acumulan (por ejemplo, aproximación + centena o terminación + reintegro), se incluye la pedrea de Navidad 2025 y las terminaciones de El Niño que faltaban. En Navidad 2020–2024 se avisa de que el resultado no incluye la pedrea. Vuelve a comprobar los décimos de años anteriores para actualizar su importe.

## [1.15.3] - 2026-12-02

### Changed
- **Carga inicial más rápida:** la pestaña de certificación legal (con las librerías de PDF y certificados) se descarga solo al abrirla. El fichero principal pasa de 1,2 MB a 414 KB (105 KB comprimido) y sigue disponible sin conexión.
- **`npm run lint` vuelve a funcionar** con ESLint 9 (TypeScript y React Hooks) y 0 errores.
