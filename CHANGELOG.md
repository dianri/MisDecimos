# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.18.0 – 1.18.3](docs/changelog/1.18.md) · [1.17.x](docs/changelog/1.17.md) · [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.18.5] - 2026-12-03

### Fixed
- **Histórico de Navidad 2023:** dos de los ocho quintos premios estaban mal (05427 y 45742 en lugar de 45353 y 92023); un décimo con esos números daba un resultado equivocado.
- **Pedrea de 2023 y 2024:** la comprobación de décimos de esos sorteos ya incluye la pedrea (100 € por décimo) y deja de avisar de que no la tiene; solo 2020–2022 siguen sin ella.

### Changed
- **Ajustes tras el cambio de dominio:** Vercel compila con el preset Vite y Node 22 (fijado también en `package.json`) y las notificaciones push se identifican con la web `https://www.misdecimos.es` en lugar del correo del dominio anterior.

## [1.18.4] - 2026-12-03

### Fixed
- **Cobros en una simulación:** la solicitud y el recordatorio de cobro de un premio simulado también llevan «🧪 Simulación:», y los importes de estos avisos se escriben en formato español (500,00 €). La tarjeta del premio dice «Resultado simulado · Prueba» en lugar de «Resultado oficial».
- **Mensajes en español y más claros:** los errores al pedir o verificar el código de acceso ya no salen en inglés; si el móvil no tiene cámara o está ocupada, el escáner lo dice en lugar de hablar de «cambiar de aplicación».
- **Textos de la firma:** se aclara que con un `.p12` la clave privada y la contraseña nunca salen del móvil (solo la firma y la parte pública del certificado) y se nombran las autoridades admitidas en lugar del DNIe.
