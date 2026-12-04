# AGENTS.md — Reglas de Ingeniería y Flujo de Trabajo (MisDecimos)

Este documento define las normas obligatorias de arquitectura, flujo Git, base de datos y documentación para cualquier agente de IA o desarrollador que trabaje en **MisDecimos** (`https://github.com/dianri/MisDecimos`).

> **Agentes locales y en la nube:** las normas son idénticas para ambos. Un agente que se ejecute en la nube (Claude Code web, ramas de sesión `claude/*`, etc.) trabaja exactamente igual que uno local: crea su rama `feat/` o `fix/` desde `develop`, la fusiona en `develop` y publica la release en `main` siguiendo la sección 2. La rama de sesión `claude/*` no se usa para el trabajo y puede eliminarse al terminar.

## 1. Stack y Principios de Arquitectura
- **Frontend:** React 18+ + Vite + TypeScript + Tailwind CSS + `vite-plugin-pwa` (Mobile-First PWA).
- **Backend:** Supabase Cloud (Proyecto ID: `xmdghpyfrblmtjtevtru`) — PostgreSQL, RLS, Funciones RPC (`SECURITY DEFINER`), Triggers PL/pgSQL, Supabase Realtime, Storage (bucket público `avatars` con 2MB de límite) y Edge Functions (Deno/TypeScript).
- **Seguridad y Sanitización:** Toda entrada de texto de usuario (nombres, teléfonos, notas) debe pasar por `sanitizeText` (`src/lib/sanitize.ts`) antes de persistirse. Toda URL de imagen externa debe validarse mediante `safeImageUrl`.
- **PWA & Push:** Service Worker con soporte offline (`vite-plugin-pwa`, genera `sw.js` en el build) y Web Push nativo vía VAPID (`public/push-sw.js`; iconos, badges monocromos y URLs absolutas `https://www.misdecimos.es/...`).
- **Dominio:** producción en `https://www.misdecimos.es` (DNS en Cloudflare, registrado en DonDominio). Las URLs públicas se generan con `APP_PUBLIC_ORIGIN` (`src/lib/appDomain.ts`); no se escriben dominios a mano en el código (lo comprueba `appDomain.test.ts`).
- **Resultados de lotería:** `check-prizes` usa el histórico embebido (`historicalDraws.ts`) para sorteos pasados y la API pública de El País (`api.elpais.com`) para sorteos en curso, con respaldo automático en el listado de RTVE publicado por NumerosLoteriaNavidad (`fallbackFeed.ts`) si El País falla. No usa API keys externas.
- **Single Source of Truth (Fuente Única de Verdad):**
  - Toda la lógica crítica (creación de décimos, cálculo y cesión de porcentajes, códigos de 6 dígitos, aceptación/rechazo de invitaciones, solicitudes de renuncia, comprobación y cobro de premios, verificación de firmas con certificado digital (Edge Function `verify-signature`), notificaciones a otros usuarios y auditoría inmutable) reside **exclusivamente** en funciones RPC transaccionales (`SECURITY DEFINER`) y Edge Functions en Supabase, nunca únicamente en el cliente React.
  - Las claves privadas VAPID y la `service_role` residen **exclusivamente** en Supabase Secrets / Edge Functions, nunca en variables `VITE_*`.

## 2. Flujo Git Obligatorio
1. **Ramas protegidas:** Prohibido commitear directamente en `main` o `develop`. Solo reciben merges `--no-ff`.
2. **Una rama por tarea, siempre desde `develop` actualizada** (`git checkout develop && git pull origin develop`):
   - `feat/<nombre-descriptivo-kebab-case>` para funcionalidades (ej. `feat/biometric-app-lock-webauthn`).
   - `fix/<nombre-descriptivo-kebab-case>` para correcciones, parches de seguridad, documentación y mantenimiento.
3. **Validación previa a merge:** Antes de integrar en `develop`, es obligatorio ejecutar y validar:
   - `npm test` (Node.js Test Runner con `node --test --experimental-strip-types`) con 0 fallos. Los tests son unitarios y puros; `jsdom` solo se admite en tests de integración puntuales que necesiten DOM (ej. `shareBatchIntegration.test.ts`).
   - `npm run typecheck` con 0 errores.
   - `npm run build` exitoso (incluyendo generación de Service Worker/PWA).
   - `npm run lint` sin errores (los avisos se revisan, no bloquean).
   - Si hay cambios de base de datos: migraciones aplicadas y registradas en Supabase según la sección 4.
4. **Integración y cierre de release:**
   - Subir la versión en `package.json` (sección 3) y actualizar la documentación (sección 5) **dentro de la rama**, antes de fusionar.
   - Fusionar la rama en `develop` con `--no-ff` y eliminarla (local y remota).
   - Fusionar `develop` en `main` con `--no-ff` (mensaje «Release vX.Y.Z») y ejecutar `git push origin develop main`, dejando activa la rama `develop`. **No se crea un tag por cada release.**
   - **Un tag por jornada:** al empezar la siguiente jornada de trabajo (cuando se crea en Trello la lista del nuevo día), se crea un único tag anotado `vX.Y.Z` sobre el último «Release» de `main` de la jornada anterior y se sube con `git push origin vX.Y.Z`. Si el push del tag no es posible (agentes en la nube), se indica una sola vez en ese momento con el comando para ejecutarlo; no se recuerda en cada tarea.
5. **Informe final obligatorio:** Al cerrar cada tarea, emitir en la respuesta un **Informe Técnico** con: rama creada/fusionada, versión, archivos modificados/creados, cambios en BD/Edge Functions (y cómo revertirlos), pruebas realizadas y estado de la documentación.

## 3. Control de Versiones y Sistema Anti-Caché
1. **Incremento SemVer en `package.json`:**
   - Cada rama `feat/` incrementa minor (ej. `1.12.0` -> `1.13.0`).
   - Cada rama `fix/` incrementa patch (ej. `1.12.0` -> `1.12.1`).
   - Agrupar en una misma rama los ajustes pequeños relacionados en lugar de publicar una versión por cada retoque.
2. **Badge Visual Permanente (`<VersionBadge />`):** La aplicación muestra siempre, de forma fija y discreta, `vX.Y.Z · <git-short-hash>` con indicador online/offline, y un modal de diagnóstico con la fecha del build y el botón *"Forzar actualización y limpiar caché"*.
3. **Auto-actualización:** El mecanismo (Workbox `autoUpdate`, `/version.json`, `useAutoAppUpdate`) está documentado en `docs/ARCHITECTURE.md`. Cualquier cambio en él debe reflejarse allí.

## 4. Base de Datos (Supabase Cloud)
1. **Migraciones inmutables y secuenciales:**
   - Prohibido editar o borrar archivos SQL ya aplicados en `supabase/migrations/`.
   - Todo cambio de esquema, RLS, función RPC o trigger requiere un nuevo archivo `YYYYMMDDHHMMSS_<descripcion>.sql`.
2. **Migraciones registradas:** Cada archivo se aplica en Supabase como migración registrada (herramienta `apply_migration` o `supabase db push`) usando como nombre exactamente el del archivo sin extensión, para que el historial de Supabase coincida con el repositorio. Prohibido aplicar cambios de esquema con SQL suelto (`execute_sql`) que no quede registrado.
3. **Paridad con pre-producción:** existe un proyecto de staging (`lpwhggayqccsmszijmqj`) usado por las previews de Vercel y `dev.misdecimos.es`. Toda migración se aplica también allí, como migración registrada con el mismo nombre, y toda Edge Function se despliega en ambos proyectos. No escribir en SQL ni en el código la URL o la clave de un proyecto concreto: usar `app_project_url()` / `app_anon_key()` en la base de datos y las variables `VITE_SUPABASE_*` / `SUPABASE_*` en la app y las funciones (ver `docs/ARCHITECTURE.md`, «Entornos»). Por ahora el flujo de publicación no cambia.
4. **Regeneración de tipos TypeScript:** Tras cualquier cambio en PostgreSQL, regenerar `src/types/database.types.ts` desde Supabase (`xmdghpyfrblmtjtevtru`).
5. **Backup previo (⏸️ SUSPENDIDO TEMPORALMENTE desde 2026-12-01 por decisión del propietario):** Ya **no es obligatorio** ejecutar `npm run db:backup` antes de cambiar la base de datos, ni detenerse por falta de `SUPABASE_DB_URL`. Si existe `SUPABASE_DB_URL`, sigue siendo recomendable. La suspensión se levantará cuando el propietario lo indique; mientras tanto, el plan de reversión del punto 7 es la salvaguarda obligatoria.
6. **Triggers defensivos en tablas de producción:** Cualquier trigger añadido sobre tablas ya activas en producción (`tickets`, `ownership_shares`, `pending_invites`, `profiles`, etc.) debe comprobar en su primera línea si el registro pertenece a la nueva funcionalidad y ejecutar un **retorno inmediato (`RETURN NEW;` / `RETURN OLD;`)** para todos los registros normales de producción. Excepción: los triggers de **protección** (`guard_client_*`), que deben aplicarse a todos los registros y retornan de inmediato cuando quien escribe no es un rol de la API (`current_user` distinto de `authenticated`/`anon`), para no afectar a las RPC ni a los triggers del servidor.
7. **Plan de reversión (Rollback) obligatorio:** Toda migración debe terminar con un bloque comentado `-- ROLLBACK:` que deshaga sus cambios sin afectar a los datos existentes:
   - Para objetos nuevos: las sentencias `DROP TRIGGER`, `DROP FUNCTION`, `DROP POLICY`, `DROP TABLE` / `ALTER TABLE ... DROP COLUMN` exactas.
   - Para objetos que se sustituyen (`CREATE OR REPLACE FUNCTION`, `DROP/CREATE POLICY`, triggers): la **definición anterior completa**, copiada de producción antes del cambio (`pg_get_functiondef`, `pg_get_triggerdef`, `pg_policies`), lista para volver a crearla.
   - Si la reversión borraría datos creados por la funcionalidad (tablas o columnas nuevas), indicarlo en el bloque.
8. **Revertir una funcionalidad ya aplicada:** Nunca se edita ni se borra la migración original. Se crea una **nueva** migración `YYYYMMDDHHMMSS_revert_<descripcion>.sql` con el contenido de su bloque `-- ROLLBACK:`, se aplica como migración registrada, se revierte el código con `git revert -m 1 <merge-commit>` en una rama `fix/revert-<descripcion>` y se publica como cualquier otra release. Así Git conserva tanto el cambio como su reversión.

## 5. Seguridad del Backend (checklist en cada cambio de BD o Edge Function)
- Ninguna política RLS de `INSERT`/`UPDATE` con `WITH CHECK (true)`: limitar siempre a `auth.uid()` o a la relación del usuario con el registro.
- Las notificaciones a otros usuarios se crean solo desde RPCs o Edge Functions que verifiquen la relación del emisor con el décimo, nunca con `insert` directo desde el cliente.
- Las RPC no aceptan del cliente valores que deban ser fiables (importes de premio, estados oficiales, identidad de otro usuario); los calcula o verifica el servidor.
- Las Edge Functions verifican quién las llama (JWT de usuario, `service_role` o secreto compartido) antes de actuar.
- Revocar `EXECUTE` a `anon` en funciones que no deban ser públicas.
- `profiles`: el correo y el teléfono solo se leen con `get_my_profile()`; las consultas a `profiles` (también embebidas) enumeran columnas permitidas (`id, display_name, avatar_url`), nunca `*`.
- CSP en `vercel.json`: sin scripts en línea; cualquier dominio externo nuevo que use la app (API, imágenes, fuentes) se añade explícitamente a la directiva que corresponda.
- Las tablas cuyos registros gestionan las RPC (`tickets`, `ownership_shares`, `pending_invites`) no tienen políticas `INSERT`/`DELETE` para clientes salvo necesidad justificada, y sus `UPDATE` directos pasan por una **lista blanca de columnas** (`guard_client_*`). Las columnas nuevas quedan protegidas por defecto: si alguna debe poder editarse desde la app, añadirla explícitamente a la lista blanca en una migración nueva.
- Probar cada cambio de permisos con los dos lados: intentos de abuso (deben fallar) y operaciones legítimas de la app actual (deben seguir funcionando), en transacciones que se deshacen.

## 6. Documentación al Cerrar una Tarea
- Actualizar siempre `CHANGELOG.md` y `docs/STATUS.md` (la versión de `package.json` debe aparecer en ambos; lo comprueba `docsSync.test.ts`).
- Actualizar `README.md` si se añaden páginas, Edge Functions, variables o comandos.
- En ramas `feat/` que añadan o modifiquen pantallas, pestañas, modales, gestos o flujos, o que alteren el esquema SQL o las reglas de negocio: actualizar `docs/SCREENS_GUIDE.md`, `docs/ARCHITECTURE.md` y `docs/BUSINESS_RULES.md`.
- En ramas `fix/`: actualizar `docs/SCREENS_GUIDE.md` solo si cambia el comportamiento visible documentado.
- Revisar `AGENTS.md` si cambian las convenciones de ingeniería o de flujo.
- **Formato del CHANGELOG:** `CHANGELOG.md` contiene solo `[Unreleased]`, la versión actual y la anterior; las versiones antiguas se mueven a `docs/changelog/`. Cada entrada describe en 1-3 líneas qué cambia para el usuario o el sistema, sin listar rutas de archivos (eso ya lo registra Git).
