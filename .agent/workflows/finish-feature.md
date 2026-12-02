# Workflow: Cerrar tarea y publicar release (`finish-feature`)

Cierre, verificación, integración y publicación de una rama `feat/` o `fix/` en **MisDecimos**. Se aplica igual a agentes locales y en la nube.

## Pasos

1. **Base de datos (si la tarea la modifica):**
   - Cada cambio está en un archivo nuevo `supabase/migrations/YYYYMMDDHHMMSS_<descripcion>.sql` con bloque `-- ROLLBACK:` completo (incluye la definición anterior de lo que se sustituye).
   - Aplicado en Supabase (`xmdghpyfrblmtjtevtru`) como migración registrada con el mismo nombre que el archivo, y verificado con `list_migrations`.
   - `src/types/database.types.ts` regenerado desde Supabase.
   - Edge Functions modificadas desplegadas.
   - `npm run db:backup` recomendado si existe `SUPABASE_DB_URL` (obligatoriedad suspendida temporalmente, ver `AGENTS.md` §4.4).

2. **Versión (en la rama, antes de fusionar):**
   - `package.json`: `feat/` sube minor, `fix/` sube patch.

3. **Documentación (en la rama, antes de fusionar):**
   - `CHANGELOG.md`: nueva sección `[X.Y.Z] - AAAA-MM-DD` con entradas cortas. Mover a `docs/changelog/` la versión que deja de ser «anterior», de modo que solo queden `[Unreleased]`, la actual y la anterior.
   - `docs/STATUS.md`: versión actual, fecha y pendientes.
   - `README.md`, `docs/SCREENS_GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/BUSINESS_RULES.md` y `AGENTS.md` según `AGENTS.md` §6.

4. **Validación (0 fallos):**
   ```bash
   npm test
   ```
   ```bash
   npm run typecheck
   ```
   ```bash
   npm run build
   ```

5. **Commit en la rama** (añadir los archivos concretos, revisando `git status` antes):
   ```bash
   git commit -m "<feat|fix>(<modulo>): <descripcion breve>"
   ```

6. **Integrar en `develop`:**
   ```bash
   git checkout develop
   git pull origin develop
   git merge --no-ff <feat|fix>/<nombre>
   ```
   ```bash
   git branch -d <feat|fix>/<nombre>
   ```
   ```bash
   git push origin --delete <feat|fix>/<nombre>
   ```
   (El borrado remoto solo si la rama se llegó a publicar.)

7. **Publicar la release en `main`:**
   ```bash
   git checkout main
   git pull origin main
   git merge --no-ff develop -m "Release vX.Y.Z"
   git tag -a vX.Y.Z -m "Release vX.Y.Z"
   git push origin develop main --tags
   git checkout develop
   ```

8. **Informe Técnico de entrega** (en la respuesta final):
   - **Rama:** creada y fusionada, versión y tag publicados.
   - **Archivos:** modificados / creados.
   - **Base de datos y Edge Functions:** migraciones aplicadas, funciones desplegadas y cómo revertirlas.
   - **Pruebas:** resultado de `npm test`, `npm run typecheck` y `npm run build`, y comprobaciones manuales.
   - **Documentación:** archivos actualizados.
