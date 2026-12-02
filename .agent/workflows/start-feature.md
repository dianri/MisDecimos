# Workflow: Iniciar tarea (`start-feature`)

Apertura estándar de cualquier tarea (`feat/` o `fix/`) en **MisDecimos**. Se aplica igual a agentes locales y en la nube.

## Pasos

1. **Leer las reglas y el estado:**
   - `AGENTS.md` (normas vigentes).
   - `docs/STATUS.md` (versión actual y pendientes conocidos).

2. **Preparar Git:**
   - Árbol de trabajo limpio (`git status`).
   - Partir de `develop` actualizada:
     ```bash
     git checkout develop
     git pull origin develop
     ```

3. **Crear la rama de la tarea:**
   - Funcionalidad nueva (sube minor):
     ```bash
     git checkout -b feat/<nombre-descriptivo-kebab-case>
     ```
   - Corrección, seguridad, documentación o mantenimiento (sube patch):
     ```bash
     git checkout -b fix/<nombre-descriptivo-kebab-case>
     ```
   - Agentes en la nube: no trabajar en la rama de sesión `claude/*`; crear la rama `feat/` o `fix/` igual que en local.

4. **Si la tarea toca la base de datos:**
   - Consultar en Supabase la definición actual de las funciones, triggers y políticas que se vayan a sustituir, para incluirla en el bloque `-- ROLLBACK:` de la migración (`AGENTS.md` §4.6).
   - Revisar el checklist de seguridad (`AGENTS.md` §5).
