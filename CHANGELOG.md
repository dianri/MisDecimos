# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.16.x](docs/changelog/1.16.md) · [1.15.x](docs/changelog/1.15.md) · [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.17.1] - 2026-12-03

### Changed
- **Instalar la app al entrar:** al pulsar «Verificar y entrar» desde el navegador se ofrece instalar la aplicación (botón grande, «Ahora no» para seguir y casilla «No volver a mostrar»). Se elimina el aviso de instalación que aparecía después de iniciar sesión.
- **Pantalla de acceso más limpia:** nuevo subtítulo, aviso del código temporal de 6 dígitos, un solo recuadro verde tras enviarlo y pie solo con Privacidad y Términos.
- **Listado de décimos:** escudo verde (firmado) o gris (sin firmar) junto al número, que abre la certificación; el botón «Compartir» ya no lleva icono.
- **Certificación y firma:** «Certificado Digital (Opcional)», «Validez jurídica plena», declaraciones más breves, botón «Certificar» y botón «Adjuntar o capturar foto» más grande y accesible.
- **Números sin «#»** en la app y en los avisos (solicitud de firma, custodia firmada y renuncia). Escáner: «Entrada manual» y «Apunta al código de barras o QR».

## [1.17.0] - 2026-12-02

### Added
- **Continuar con Google:** nuevo acceso con la cuenta de Google en la pantalla de inicio, junto al código por correo. Exige aceptar los Términos, vuelve a la misma página (no se pierden los enlaces de invitación) y muestra en español si se cancela o falla. Si el correo ya tenía cuenta, Google se vincula a ella y se conservan los décimos. Oculto en la app instalada en iPhone, donde la sesión se quedaría en Safari.
- **Páginas públicas** `/privacidad` (Política de Privacidad) y `/terminos` (Términos y Condiciones), enlazadas desde la pantalla de acceso.
- **Perfil:** muestra los métodos de acceso vinculados a la cuenta (código por correo, Google).

### Security
- Las fotos de perfil externas (como las de Google) se validan antes de mostrarse en el reparto del décimo y no envían la dirección de la página de origen.

