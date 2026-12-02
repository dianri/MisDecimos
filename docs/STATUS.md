# Estado del Proyecto — MisDecimos

**Versión actual:** `1.14.2` (Producción estable)  
**Última actualización:** 2026-12-02  
**Rama de producción:** `main` (tag `v1.14.2`)  
**Rama de desarrollo:** `develop`  
**Backend Supabase:** `xmdghpyfrblmtjtevtru`

> Historial detallado: [CHANGELOG.md](../CHANGELOG.md) (versiones recientes) y [docs/changelog/](./changelog/) (archivo).

---

## 🧭 Fases del proyecto

- [x] **Fase 1 (v0.1.0) — Cimientos:** Git Flow, esquema PostgreSQL con RLS y RPCs `SECURITY DEFINER`, Realtime, PWA y `<VersionBadge />`.
- [x] **Fase 2 (v0.2.0) — Autenticación y perfil:** login por Email OTP, sanitización de entradas, avatares y Web Push VAPID.
- [x] **Fase 3 (v0.3.0) — Captura de décimos:** parser GS1-128 SELAE, escáner de código de barras y boleto realista.
- [x] **Fase 4 (v0.4.0) — Participaciones:** reparto manual o a partes iguales, invitaciones con código de 6 dígitos, QR/WhatsApp y renuncias.
- [x] **Fase 5 (v0.5.0) — Premios:** Edge Function `check-prizes` con histórico 2020–2025, confirmación de cobro y auditoría.
- [x] **Fase 6 (v0.6.0) — Notificaciones y auditoría:** Web Push en segundo plano (`send-push` + trigger `pg_net`), bandeja de alertas y centro de auditoría.
- [x] **Fase 7 (v1.0.x) — Producto y certificación legal:** navegación de 3 pestañas, sistema visual OLED, pantalla de premios, gestos swipe, archivado y certificación legal de custodia (firma digital AutoFirma / `.p12`, firma manuscrita y PDF legal).
- [x] **Fase 8 (v1.1 – v1.12) — Experiencia y robustez:**
  - Instalación de la PWA y compartir la app (v1.1, v1.4).
  - Foto automática del anverso al escanear (v1.5) y aviso a partícipes al firmar la custodia (v1.3).
  - Aceptación obligatoria de Términos y Condiciones (v1.6).
  - Participaciones en tiempo real (v1.7), notas del propietario y notas privadas por usuario (v1.8, v1.9).
  - Rediseño de Detalles y Reparto, alias editables y estado `ENVIADA` (v1.10).
  - Actualización automática de la PWA y deep-links en Vercel (v1.11).
  - Bloqueo biométrico opcional con WebAuthn (v1.12).
- [x] **Fase 9 (v1.13) — Seguridad de notificaciones y avisos de comprobación:** `send-push` protegida con secreto, importe de premio fijado solo por el servidor, política de notificaciones cerrada y avisos de comprobación con y sin premio solo cuando cambia el resultado.
- [x] **Fase 10 (v1.14) — Bloqueo fiable en Android:** código de 4 dígitos de respaldo con límite de intentos, modo solo código y huella compatible con Bitwarden (llaves descubribles, sin `allowCredentials`).

---

## 📋 Pendientes

**Seguridad:**
- Retirar en una próxima release el permiso transitorio de `notifications_insert` para `CUSTODY_CERTIFIED` / `CUSTODY_SIGN_REQUEST` (apps antiguas), dejando solo `user_id = auth.uid()`.
- Revocar `EXECUTE` a `anon` en el resto de RPC que no deban ser públicas (hoy todas las antiguas lo tienen; fallan sin sesión, pero conviene cerrarlo).
- La simulación de premio (solo depositario) sigue generando avisos reales `PRIZE_WON` a los partícipes, como hasta ahora.

**Verificado en dispositivo real (v1.14.2):**
- Android + Bitwarden (autocompletado activo y como servicio preferido): registro y desbloqueo con huella correctos. Con el servicio en «Ninguno» Android devuelve `NotReadableError`; el mensaje explica cómo corregirlo y queda el código de 4 dígitos.
- Pendiente: las llaves creadas antes de la v1.14 pueden acumularse en el gestor (una por cada activación); se pueden borrar a mano.

**Mantenimiento:**
- El historial de migraciones de Supabase no registra 22 de las migraciones anteriores al 2026-12-02 (el esquema sí está al día). Las nuevas ya se registran según `AGENTS.md` §4.2.
- Los importes de los avisos usan formato `20.00 €` (configuración numérica de la base de datos); valorar formato español `20,00 €`.
- Bundle principal de 1,2 MB: cargar bajo demanda `pdf-lib` y `node-forge`.
- Comprobar de extremo a extremo la consulta a la API de El País antes del sorteo del 22-12-2026.
