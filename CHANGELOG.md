# Changelog

Todos los cambios notables en este proyecto serán documentados en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y este proyecto se adhiere a [Semantic Versioning](https://semver.org/lang/es/).

> Solo se mantienen aquí `[Unreleased]`, la versión actual y la anterior. Versiones antiguas: [1.13 – 1.14](docs/changelog/1.13-1.14.md) · [1.10 – 1.12.2](docs/changelog/1.10-1.12.md) · [1.1 – 1.9](docs/changelog/1.1-1.9.md) · [1.0.x](docs/changelog/1.0.x.md) · [0.x](docs/changelog/0.x.md).

## [Unreleased]

## [1.14.3] - 2026-12-02

### Security
- **Datos críticos protegidos frente a escrituras directas:** ya no es posible, saltándose la app, cambiar el importe del premio, el estado o los datos del sorteo de un décimo, subirse el porcentaje (ni depositario ni partícipe), añadirse a un décimo ajeno o crear invitaciones que desborden el 100 %. Solo las acciones de la app, a través del servidor, modifican esos datos.
- **Cobro del depositario por el servidor:** «Marcar cobrado» pasa por una función del servidor que valida permisos y deja registro en la auditoría.

### Fixed
- **Importes que cuadran al céntimo:** al repartir en partes iguales ya no aparecen 20,01 € sobre un décimo de 20 €; los partícipes redondean a la baja y el depositario absorbe el resto, igual en listado, detalle, Premios y avisos (que ahora muestran importes en formato español).
- **«Marcar cobrado» pide confirmación** antes de aplicarse.
- **Alertas de décimos eliminados:** se marcan como «Décimo eliminado · Sin acceso» y las solicitudes de renuncia ya resueltas dejan de mostrar «Aceptar / Rechazar».
- **Erratas:** «2 Invitaciónes» y «cancelar todas las 1 invitaciones pendientes».

## [1.14.2] - 2026-12-02

### Fixed
- **Mensaje para Android sin servicio de llaves activo (`NotReadableError`):** en lugar del error genérico, explica cómo solucionarlo: en Ajustes, buscar «autocompletado» o «servicio preferido» y elegir Google o el gestor instalado (por ejemplo, Bitwarden con el autocompletado activado). Ocurre, por ejemplo, tras desinstalar un gestor o migrar apps desde otro móvil.
