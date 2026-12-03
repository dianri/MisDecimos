# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.18.0 – 1.18.4](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.18.6] - 2026-12-03

### Fixed
- **Pedrea completa y oficial en Navidad 2020–2025:** el histórico usa las listas oficiales de SELAE para 2020, 2021, 2022, 2024 y 2025. Ya no hay años sin pedrea, y se corrigen decenas de números de 2024 y 2025 que venían mal en el listado de RTVE. Comprobado con los 100.000 números de cada año, sin ninguna diferencia.
- **El Niño 2020:** la terminación 967, que salió dos veces, ahora cobra dos veces (200 € por décimo, más el reintegro).

## [1.18.5] - 2026-12-03

### Fixed
- **Histórico de Navidad 2023:** dos de los ocho quintos premios estaban mal (05427 y 45742 en lugar de 45353 y 92023); un décimo con esos números daba un resultado equivocado.
- **Pedrea de 2023 y 2024:** la comprobación de décimos de esos sorteos ya incluye la pedrea (100 € por décimo) y deja de avisar de que no la tiene; solo 2020–2022 siguen sin ella.

### Changed
- **Ajustes tras el cambio de dominio:** Vercel compila con el preset Vite y Node 22 (fijado también en `package.json`) y las notificaciones push se identifican con la web `https://www.misdecimos.es` en lugar del correo del dominio anterior.
