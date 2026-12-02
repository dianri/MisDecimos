# Estado del Proyecto — MisDecimos

**Versión actual:** `1.12.2` (Producción estable)  
**Última actualización:** 2026-12-02  
**Rama de producción:** `main` (tag `v1.12.2`)  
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

---

## 📋 Pendientes

**Seguridad (prioridad alta):**
- `send-push` acepta cualquier `userId` con la clave anónima pública: cualquiera puede enviar notificaciones push a cualquier usuario. Exigir secreto compartido o `service_role`.
- La política RLS `notifications_insert` usa `WITH CHECK (true)`: cualquier usuario puede crear notificaciones para otros. Antes de cerrarla, pasar a RPCs las tres notificaciones que hoy se crean desde el cliente (firma digital, solicitud de firma y firma manuscrita).
- `record_ticket_prize_check` recibe el importe del premio desde quien la llama y es ejecutable por usuarios: un participante podría registrar un premio falso. Restringirla a `check-prizes` (`service_role`).

**Funcionalidad acordada (notificaciones de comprobación de premios):**
- Avisar también cuando el décimo sale sin premio.
- Destinatarios: partícipes con cuota aceptada, quien comprueba y el depositario (sin duplicados).
- Avisar solo cuando cambie el resultado respecto a la comprobación anterior.
- Sin romper ninguna notificación existente.

**Mantenimiento:**
- El historial de migraciones de Supabase solo registra 4 de las 26 migraciones del repositorio (el esquema sí está al día). Registrar las nuevas según `AGENTS.md` §4.2.
- Bundle principal de 1,2 MB: cargar bajo demanda `pdf-lib` y `node-forge`.
- Comprobar de extremo a extremo la consulta a la API de El País antes del sorteo del 22-12-2026.
