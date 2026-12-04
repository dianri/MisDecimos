# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.21.0 – 1.21.5](docs/changelog/1.21.md) · [1.20.x](docs/changelog/1.20.md) · [1.19.x](docs/changelog/1.19.md) · [1.18.0 – 1.18.6](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.22.1] - 2026-12-04

### Fixed
- **App de Google Play sin barra de direcciones:** `assetlinks.json` incluye las huellas de la firma de aplicaciones de Google Play, además de la de nuestra clave, para que la app instalada desde Play se abra a pantalla completa.

## [1.22.0] - 2026-12-04

### Added
- **App Android (APK):** MisDécimos se puede instalar como app de Android. Es una Trusted Web Activity que abre `www.misdecimos.es` a pantalla completa, con notificaciones push y actualizaciones automáticas sin publicar un APK nuevo en cada versión.
- **Digital Asset Links:** `/.well-known/assetlinks.json` vincula la app Android con el dominio para que se abra sin barra de direcciones.
