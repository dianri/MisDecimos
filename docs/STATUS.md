# Estado del Proyecto — MisDecimos

**Versión actual:** `1.42.0` (Producción estable)  
**Última actualización:** 2026-12-10  
**Rama de producción:** `main` (un tag por jornada, ver `AGENTS.md` §2)  
**Rama de desarrollo:** `develop`  
**Backend Supabase:** `xmdghpyfrblmtjtevtru` (producción) · `lpwhggayqccsmszijmqj` (pre-producción, preparado)  
**Dominio de producción:** `https://www.misdecimos.es`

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
- [x] **Fase 11 (v1.14.3) — Integridad de datos:** escrituras directas protegidas en décimos, participaciones e invitaciones; cobro del depositario auditado; reparto en céntimos exacto.
- [x] **Fase 12 (v1.15) — Dominio propio:** migración a `www.misdecimos.es` (DNS en Cloudflare, correo con Resend), huella ligada a `misdecimos.es` y cabeceras de seguridad.
- [x] **Fase 15 (v1.17) — Acceso con Google y páginas legales:** «Continuar con Google» (oculto en la app instalada de iPhone), `/privacidad` y `/terminos` públicas y métodos de acceso en Perfil.
- [x] **Fase 14 (v1.16) — Fuente de respaldo e histórico corregido:** respaldo automático con el listado de RTVE (NumerosLoteriaNavidad), comprobación externa si fallan ambas fuentes y reglas de acumulación del histórico validadas con listados reales.
- [x] **Fase 16 (v1.22) — App Android:** APK instalable (Trusted Web Activity sobre `www.misdecimos.es`) con Digital Asset Links.
- [x] **Fase 13 (v1.15.1 – v1.15.2) — Sorteo y seguridad:** comprobación en directo robusta frente a fallos de la API de El País y anexo legal validado por el servidor.

---

## 🌐 Dominio e infraestructura

- **Dominio:** `misdecimos.es`, registrado en **DonDominio** (dondominio.com) con **renovación automática activada**. La gestión DNS está delegada en **Cloudflare** (plan Free, registros en modo «DNS only», sin proxy).
- **Web:** Vercel (equipo DIANRIE, proyecto `misdecimos`, preset Vite y Node 22.x, fijado también con `engines` en `package.json` desde la v1.18.5; Node 22 tiene soporte hasta abril de 2027). Dominio principal `www.misdecimos.es`; `misdecimos.es` redirige con 308 a `www`. El dominio anterior `misdecimos.dianrie.com` se redirige al nuevo (los usuarios previos eran de pruebas).
- **Correo:** Resend (región eu-west-1) con el dominio `misdecimos.es` verificado (DKIM, SPF y DMARC `p=none`). Supabase Auth envía por SMTP desde `noreply@misdecimos.es`; la Site URL y las Redirect URLs apuntan al nuevo dominio.
- **Llaves de acceso (WebAuthn):** `rpId = misdecimos.es`, válido en el apex y en `www`.

---

## 📋 Pendientes

**Seguridad:**
- Hecho en v1.15.2: guardas de servidor en el anexo legal, certificaciones y firmas inmutables, `EXECUTE` retirado a `anon`, permisos transitorios eliminados y `search_path` fijado. Quedan en el análisis de Supabase avisos informativos esperados: RPC ejecutables por `authenticated` (las usa la app), `pg_net` en el esquema `public`, `autofirma_sessions` sin políticas (solo la usa el servidor) y protección de contraseñas filtradas (la app no usa contraseñas).
- La simulación de premio (solo depositario) sigue avisando a los partícipes (`PRIZE_WON`), pero desde la v1.18.3 el aviso y el push empiezan por «🧪 Simulación:» y llevan `metadata.simulated = true` (migración `20261203190000_prize_simulation_notification_label`, probada en transacción revertida: la comprobación real no cambia). Desde la v1.18.4 también la solicitud y el recordatorio de cobro de un premio simulado (migración `20261203200000_payout_notifications_simulation_label`, que además escribe los importes como 1.000,00 €) y la tarjeta muestra «Resultado simulado · Prueba».
- Prueba completa en producción con dianrie@gmail.com y dianrie@hotmail.com (03-12-2026, v1.18.3): alta por escáner, invitación y reclamación por código, simulación con avisos y push, firma `.p12` de autoridad no admitida rechazada por el servidor, firma manuscrita, PDF legal, solicitud y confirmación de cobro y restablecimiento. Sin errores de consola ni de CSP. Queda el décimo de prueba 87671 (gmail, 50 % hotmail).

**Verificado en dispositivo real (v1.14.2):**
- Android + Bitwarden (autocompletado activo y como servicio preferido): registro y desbloqueo con huella correctos. Con el servicio en «Ninguno» Android devuelve `NotReadableError`; el mensaje explica cómo corregirlo y queda el código de 4 dígitos.
- Pendiente: las llaves creadas antes de la v1.14 pueden acumularse en el gestor (una por cada activación); se pueden borrar a mano.

**Seguridad (v1.18.1):**
- Auditoría del 03-12-2026 aplicada (puntos 1-5): perfiles visibles solo entre usuarios que comparten décimo, correo/teléfono solo vía `get_my_profile`, sin `INSERT` de clientes en `audit_events`/`notifications`, notas solo en décimos accesibles, validación en servidor de firmas/certificaciones/eventos legales y longitudes, CSP en `vercel.json`, push solo a rutas propias y relé AutoFirma ≤ 64 KB. Migración `20261203150000_security_hardening_audit` probada en transacción revertida (14 abusos bloqueados, operaciones normales de la app correctas).

**Firma digital verificada en servidor (v1.18.2, punto 6 de la auditoría):**
- Edge Function `verify-signature`: verifica la firma CMS (`pkijs`), el documento firmado (décimo, usuario, acto, cuota, foto; máximo 2 h de antigüedad) y la cadena del certificado hasta las raíces admitidas (FNMT, ACCV, Izenpe, Firmaprofesional; intermedios descargados solo de sus dominios). Migración `20261203180000_digital_signatures_server_only`: la app ya no puede insertar certificaciones ni eventos legales con certificado (comprobado en producción en transacción revertida: abusos bloqueados con 42501; manuscrita, aceptación y renuncia simple siguen permitidas).
- Pendiente (opcional, cuando se decida): admitir el **DNIe** (añadir la raíz «AC RAIZ DNIE 2» a `trustedRoots.ts`) y otras autoridades si algún usuario las usa; hasta entonces su firma se rechaza con un mensaje claro. Probar en móvil AutoFirma y `.p12` con un certificado real.

**Nombre real y nota privada en participaciones (v1.42.0):**
- Migración `20261210230000_private_share_owner_notes` (producción y staging): tabla `share_owner_notes` (`target_type` `share`/`invite`, `target_id`, `note` ≤ 80) con RLS solo para el propietario del décimo; se copiaron los 9 alias existentes y se vaciaron `ownership_shares.custom_label` / `pending_invites.custom_label`; trigger defensivo `profiles_purge_share_owner_notes` borra las notas al eliminarse la cuenta. Probado en producción en transacción revertida: el propietario ve y edita; el partícipe no ve (0 filas), no edita (0 filas) ni inserta (42501); `anon` sin acceso (42501).
- `getShareDisplayName` prioriza el nombre real del perfil; `applyOwnerNotes` rellena en memoria `custom_label` solo para el reparto del propietario (la participación aceptada hereda la nota de su invitación). Acuerdo y PDF reciben los datos sin notas.

**«Jugado» sin salto al abrir (v1.41.3):**
- La caché *stale-while-revalidate* de `TicketsPage` guarda también `pendingInvitePctByTicket`; antes se pintaba con los % pendientes vacíos (tu parte sin descontarlos) y se corregía al revalidar. Sin cambios de base de datos.

**Aviso de compartir solo con invitaciones pendientes (v1.41.2):**
- `resolveShareButtonNavigation` recibe `hasPendingInvites` (de `pendingInviteTicketIds`); sin pendientes navega sin `selectShareToShare`, así que el detalle no muestra el toast. Sin cambios de base de datos.

**«Firmados» con la firma del propietario (v1.41.1):**
- La tarjeta resumen de Participaciones cuenta como firmadas las participaciones cuyo décimo tiene certificación digital o firma táctil del depositario (`buildCustodianSignedTicketIds`), los mismos datos que el escudo de la tarjeta. Se elimina la consulta a `ticket_legal_events` de la lista. Sin cambios de base de datos.

**Notas en las tarjetas y textos legales v3 (v1.41.0):**
- `TicketsPage` carga en una sola consulta las notas privadas propias (`ticket_user_notes`, `user_id = auth.uid()`) y `TicketListItemCard` las muestra abajo en una línea truncada con «…» (`resolveCardNotePreview`), solo si existen. Términos y Política de Privacidad `2026-12-v3` con el texto del propietario (8 y 9 apartados). `TermsReacceptanceGate` pide aceptar la versión vigente a quien ya tenía sesión (z-[45], debajo del bloqueo biométrico) y guarda `terms_accepted_at`/`terms_version`; si no acepta, cierra sesión. Sin cambios de base de datos.

**Eliminación de cuenta automática (v1.40.0):**
- Migración `20261209150000_self_service_account_deletion` (producción y staging): columnas `profiles.deletion_requested_at`/`deleted_at`, tabla `account_deletion_archive` (sin acceso desde la app), RPC `request_account_deletion`, `cancel_account_deletion`, `get_account_deletion_status`, internas `_account_deletion_blocking_tickets` y `_execute_account_deletion`, proceso `process_account_deletions` programado con **pg_cron** a las 03:23 UTC y permiso de purga en `prevent_ticket_legal_events_mutation`.
- Perfil → Cuenta usa `AccountDeletionCard` (confirmación con «ELIMINAR», estado aplazado y cancelación) en lugar del `mailto:`; el correo sigue siendo la vía para quien no pueda entrar.

**Borrado verificado, importes iguales y Términos v2 (v1.39.2):**
- Migración `20261209090000_delete_own_ticket` (producción y staging): RPC `delete_own_ticket(p_ticket_id, p_from_archive)` que comprueba propietario, liquidado y participaciones aceptadas (y, desde Archivados, invitaciones pendientes) y confirma que la fila se ha borrado; la lista y Archivados la usan en lugar de `delete` directo (la política `tickets_delete` descartaba en silencio los décimos con participaciones aceptadas). `computeDisplayShares` muestra a todos el mismo % e importe a la baja (detalle, «Nueva participación», resúmenes y PDF) y `formatRemainderNote` añade al PDF el resto a cargo del propietario. Términos `2026-12-v2` con el texto del propietario (8 apartados, párrafos separados).

**Ayuda de permiso de cámara y acuerdo legal (v1.39.1):**
- `cameraPermissionHelp.ts` detecta app de Android (standalone o TWA), Chrome Android, iPhone/iPad u ordenador y muestra los pasos para reactivar la cámara en el escáner, con «Reintentar» e «Introducir a mano». El PDF con certificado se titula «Acuerdo legal de custodia», los apartados «Firma (digital) del depositario», ambos documentos acaban con `PDF_LIABILITY_DISCLAIMER` y `drawPdfText` coloca cada € por separado para que no se monte sobre el paréntesis. Sin cambios de base de datos.

**Repartir a partes iguales, eliminar invitaciones deslizando, vuelta atrás y QR entero (v1.39.0):**
- Migración `20261208120000_equalize_ticket_shares` (producción y staging): nueva RPC `equalize_ticket_shares(p_ticket_id)` (solo propietario, reparto abierto) que iguala aceptadas y pendientes con el mismo cálculo que el reparto igualitario (el propietario entra si tiene ≥ 0,10 %; resto de centésimas para él), avisa con `SHARE_INCREASED`/`SHARE_DECREASED` y registra `REPARTO_IGUALADO`. Probado en producción en transacción revertida (50/25/25 → 33,34/33,33/33,33; 40/10/25/25 sin participar → 0/25/25/25; reparto ya igual y otro usuario bloqueados). En la app: deslizar la tarjeta del propietario (acción dorada, solo si `needsEqualization`), invitaciones pendientes con «Eliminar» al deslizar, el PDF anota el igualado, la lista conserva la pestaña al volver (la casita ya no la reinicia al montar) y el QR se dimensiona con `computeShareQrSize`.

**Reparto exacto, editar décimo y compartir paso a paso (v1.38.0):**
- Migración `20261208090000_exact_split_and_ticket_edit` (producción y staging, funciones idénticas comprobadas por md5): `create_equal_split_participations` trunca las partes y deja el resto al propietario (participe o no); `cancel_pending_invite` en modo «repartir» recalcula el reparto completo cuando es igualitario (4 → 3 → 2 partes deja 50 % / 50 %); nuevas `can_edit_ticket_details` y `update_ticket_details` (solo propietario, sin participaciones aceptadas, sin firma ni comprobación; evento `DECIMO_EDITADO`). Probado en producción en transacción revertida (33,34/33,33/33,33 → 50/50; sin participar 0,01 oculto; edición bloqueada con participación aceptada, a otro usuario y por `UPDATE` directo). En pantalla el propietario ve el mismo % que los demás (`visibleOwnerPercent`). Editar al deslizar (Eliminar arriba, Editar abajo) reutiliza `TicketFormModal` en modo edición. `ShareInviteModal` guía paso a paso con barra de progreso y salta las invitaciones que ya no están pendientes (`resolveUnavailableInviteIds`), lo que corrige el envío de una invitación ya reclamada.

**Sin resalte al deslizar partícipes (v1.37.1):**
- `SwipeableShareCard` pinta el rojo de la acción con 22 px extra por debajo de las esquinas (como `SwipeableTicketCard`) y la tarjeta del partícipe pierde la sombra, así que al deslizar no asoma ningún borde claro. Sin cambios de base de datos.

**Mensajes al compartir y diseño (v1.37.0):**
- Texto nuevo de WhatsApp para invitaciones (sorteo abreviado con `shortDrawName`) y para compartir la app; vista previa con `og-icon.png` (256 px, negro a sangre) y descripción «Organiza, comparte y comprueba tu lotería de forma clara y sencilla.». Inicio en «Participaciones» si el usuario no tiene décimos propios (`resolveInitialHomeFilter`, salvo filtro explícito). Donut con un tramo y color por partícipe (`PARTICIPANT_COLORS`), sin franjas laterales en sus tarjetas, y pista de deslizar más lenta (≈4,8 s). Sin cambios de base de datos.

**Sin volver a firmar, cambios de porcentaje en el PDF y un solo escudo (v1.36.0):**
- Un aumento de porcentaje por reparto no obliga a volver a firmar: se quita el aviso «Volver a firmar» (partícipe y propietario) y la migración `20261206120000_one_signature_per_participation` (producción y staging) devuelve `guard_client_handwritten_signature_insert` a una firma manuscrita por participación. Probado en producción en transacción revertida: segunda firma tras subir el porcentaje bloqueada; primera firma de otro partícipe admitida. El anexo cronológico del PDF añade, desde `audit_events`, los rechazos (`PARTICIPACION_RECHAZADA`) y las invitaciones eliminadas (`PARTICIPACION_CANCELADA`, recuperar o repartir). La lista usa el escudo dorado para los dos tipos de firma.

**Casita siempre visible y AAB 1.0.1 (v1.35.1):**
- La casita de la cabecera aparece en todas las pantallas. AAB 1.0.1 (código 2) de la app Android generado y firmado con la clave de subida, con el icono adaptable a sangre; subido a Play Console y enviado a revisión (06-12-2026); la app está en prueba cerrada (14 días). Sin cambios de base de datos.

**Reglas de reparto y re-firma (v1.35.0):**
- Solo reparto a partes iguales (`create_manual_participation` sin permiso para `authenticated`), una sola vez y nunca tras comprobar el décimo (`is_ticket_sharing_closed`). Rechazo, renuncia voluntaria y renuncia pedida regeneran una invitación del mismo porcentaje (`pending_invites.regenerated_from`); `cancel_pending_invite(p_invite_id, p_mode)` recupera o reparte a partes iguales (aviso `SHARE_INCREASED`). Firmas manuscritas con historial (una por custodio, varias por participación si su porcentaje aumenta); aviso «Volver a firmar» en Acuerdo (retirado en v1.36.0). Migraciones `20261206090000_sharing_rules_equal_split_regenerate` y `20261206100000_waiver_regenerate_resign` en producción y staging, probadas en transacciones revertidas.

**Cuenta, ayuda, firmados y pista de deslizar (v1.34.0):**
- Perfil con fila «Cuenta» (métodos de acceso y eliminar cuenta) y scroll recordado al volver; «Activar notificaciones»; Ayuda y contacto con textos nuevos y vuelta a `/perfil`; Historial sin tarjeta técnica; Participaciones con «Firmados: X de Y» (eventos `PARTICIPATION_SIGNED` / `HANDWRITTEN_PARTICIPATION_SIGNED` propios); pista única de deslizar por dispositivo; capa de color bajo las esquinas; teclado numérico en el código de invitación. Sin cambios de base de datos.

**Perfil unificado, bloqueo por separado y casita (v1.33.0):**
- Perfil según el diseño acordado: identidad, Apariencia y un único menú (Datos personales, Notificaciones y dispositivo, Seguridad, Historial de movimientos, Décimos archivados, Ayuda y contacto) con subpantallas. Huella y código independientes con «Entrar con mi correo» como recuperación. Casita de inicio fuera de la pantalla principal. Números con la letra de la app. Sin cambios de base de datos.

**Pestañas Décimos · Participaciones · Premiados (v1.32.0):**
- Décimos = los que guardas tú (compartidos o no; resumen «Jugado» y «Compartidos: X de Y»), Participaciones = las de décimos de otra persona («Jugado» y «Sorteados»), Premiados sin cambios. Etiqueta «Compartido con N» en tus décimos repartidos. Sin cambios de base de datos.

**Activar notificaciones desde Notificaciones (v1.31.0):**
- Recuadro con «Activar» en `AlertsPage` si el dispositivo no tiene las notificaciones activadas (`resolvePushBannerState`), o aviso si están bloqueadas. Sin cambios de base de datos.

**Enlace del correo en la app de Android (v1.30.1):**
- Ruta `/entrar?token_hash=…&type=email`: `AuthContext` valida con `verifyOtp` dentro de la app (App Links abre el enlace en la app instalada). Pendiente: cambiar en Supabase (producción y staging) las plantillas «Magic Link» y «Confirm signup» para que el enlace sea `{{ .SiteURL }}/entrar?token_hash={{ .TokenHash }}&type=email`. Sin cambios de base de datos.

**Pantalla de entrada e icono Android (v1.30.0):**
- Login sin contenedor (Google primero, «Código por correo» desplegable, Términos aparte); contraseña solo en la app de Android o con `?acceso=revisor`. Nuevo icono adaptable de Android a sangre: pendiente generar y subir el AAB 1.0.1 (código 2) a Play Console. Sin cambios de base de datos. El escáner ya se cargaba bajo demanda (v1.18.3) y el lint sigue sin avisos.

**Invitaciones y reparto (v1.29.0):**
- Modal «Invitación» con solo «Rechazar» (doble pulsación) y «Aceptar»; importe de la participación sobre el precio total del décimo (`computeInviteAmounts`, `src/lib/inviteAmount.ts`). Migración `20261205170000_invite_preview_ticket_price` (la vista previa de `accept_pending_invite` devuelve `ticket_price` y `decimo_count`) en producción y staging. «Repartir mi X %», una línea por participación en el desglose, WhatsApp sin código y «Usar código» neutro en el escáner.

**Lista: pestañas y tarjetas resumen (v1.28.0):**
- Pestañas «Todos · Compartidos · Premiados» (sin «Sin premio»). Resúmenes en `src/lib/listSummaries.ts` y `<ListSummaryCard />`: jugado y sorteados (Todos), personas y repartos aceptados por todos (Compartidos), ganado y cobrado (Premiados). Tarjetas sin rótulo «Número», «×N» solo para el propietario, sin filos verde/rojo en reposo y franja de fondo bajo «Añadir». Sin cambios de base de datos.

**Acuerdo en lugar de Certificación (v1.27.0):**
- Textos de la app, PDF, historial y avisos: «Acuerdo», «Firma de acuerdo», «firma táctil». Migración `20261205100000_agreement_notification_texts` (solo textos de `notify_custody_signed` y `request_custody_signature`) en producción y staging. Términos `2026-12-v1` (hay que volver a aceptarlos) con aviso de no responsabilidad; el escáner ya no sube foto automática; escudo solo con firma (dorado = certificado, pluma = firma táctil).

**Ayuda y sugerencias (v1.26.0):**
- Pantalla `/ayuda` (alias `/soporte` y `/contacto`), enlazada desde Perfil: preguntas frecuentes, contacto y formulario de dudas/sugerencias (solo con sesión). La Edge Function `support-message` (`verify_jwt: true`) toma la identidad y el correo del JWT, sanea el texto, limita a 3 mensajes por hora y 10 por día por usuario, guarda en `support_messages` (solo `service_role`) y envía el aviso con Resend a `soporte@misdecimos.es` con `reply_to` del usuario. Migración `20261204180000_support_messages` y función en producción y staging.

**Hasta 3 avisos por correo de tester (v1.25.2):**
- Un mismo correo puede enviar el formulario de `/testers` hasta 3 veces (cada vez llega un aviso, marcado «2.º aviso» o «3.er aviso»); el 4.º intento responde 409 con el mensaje de esperar y revisar el correo no deseado. Migración `20261204170000_tester_signup_attempts` (columnas `attempts`, `last_attempt_at` y RPC `bump_tester_signup`, solo `service_role`) en producción y staging.

**Mensaje listo para el tester (v1.25.1):**
- El aviso «Nuevo tester» trae el texto para enviarle cuando ya está añadido en Play Console (enlace a `/testers`, mismo correo de Google, 14 días) y el botón «Responder con este mensaje» (`mailto:` con el texto ya escrito).

**Página «Hazte tester» (v1.25.0):**
- `/testers` explica cómo unirse a la prueba cerrada de Google Play e instalar la app, cómo usarla e instalarla en iPhone desde la web, y tiene un formulario para apuntarse. Las altas se guardan en `tester_signups` (solo accesible por la Edge Function `tester-signup`) y llegan por correo al propietario (Resend → `testers@misdecimos.es` → catch-all de Cloudflare). Migración `20261204160000_tester_signups` y función desplegadas en producción y staging.

**Tags de versión por jornada (v1.24.1):**
- Ya no se crea un tag en cada release: se crea uno solo por jornada, al empezar la siguiente, sobre el último «Release» de `main` del día anterior.

**Eliminación de cuenta por solicitud (v1.24.0):**
- Página pública `/eliminar-cuenta` (`LegalPage`, contenido en `legalPages.ts`) y bloque «Eliminar mi cuenta» en Perfil que abre un `mailto:` a `privacidad@misdecimos.es` con asunto fijo y el correo de la cuenta. Es la URL de eliminación declarada en Google Play (Seguridad de los datos).
- Plazo comprometido: 30 días. Se borran cuenta, perfil, décimos no compartidos, notas, suscripciones push, avisos e invitaciones pendientes; los datos de décimos compartidos (porcentaje, auditoría, cobros, firmas y certificados) se conservan bloqueados hasta 5 años y el nombre se muestra como «Usuario eliminado».
- Pendiente: `privacidad@misdecimos.es` no recibía correo (sin MX). Activar Cloudflare Email Routing con reenvío al correo del propietario (el conector MCP no tiene permisos de Email Routing). Definir el procedimiento SQL de borrado/anonimización cuando llegue la primera solicitud (migración/RPC de administración).

**Entrar con contraseña (v1.23.0):**
- Paso `password` en `LoginPage` con `signInWithPassword`, para la cuenta de revisión de Google Play (Play Console → «Datos de inicio de sesión»). La cuenta la crea el propietario en Supabase (*Authentication → Users → Add user*, *Auto Confirm*); su contraseña no está en el repositorio. Comprobado que el acceso con contraseña está activo en producción (responde `invalid_credentials` con datos falsos) y la pantalla con Playwright.
- Pendiente: crear la cuenta de revisión, entrar una vez (Términos y un décimo de ejemplo) y rellenar «Datos de inicio de sesión» en Play Console.

**`assetlinks.json` sin caché (v1.22.2):**
- La app de Play (firmada con `77:CA…`, comprobado en el APK universal de Play y en el móvil) seguía con barra: Chrome tenía en caché el `assetlinks.json` anterior (solo con `7B:3D…`) por el `max-age=3600`. Ahora se sirve con `max-age=0, must-revalidate`.

**App Android en Google Play (v1.22.1):**
- La app `es.misdecimos.app` está en la prueba interna de Google Play con la firma de aplicaciones de Play: Google vuelve a firmarla con su propia clave y nuestro keystore pasa a ser la clave de subida. `assetlinks.json` incluye las tres huellas SHA-256 de firma de Google (clásica, poscuántica y anterior) además de la nuestra (APK instalado a mano).
- Pendiente: ficha de Play Store, contenido de la app (privacidad, acceso con cuenta de prueba, clasificación, seguridad de los datos) y la prueba cerrada (12 testers durante 14 días si la cuenta lo exige) antes de producción.

**App Android (v1.22.0):**
- Trusted Web Activity generada con Bubblewrap en `android/` (paquete `es.misdecimos.app`, abre `https://www.misdecimos.es/`, notificaciones delegadas en la app). No empaqueta la web: carga la de producción, así que cada release de Vercel llega sola sin publicar otro APK.
- `public/.well-known/assetlinks.json` con la huella SHA-256 de la clave de firma (sin él se vería la barra de direcciones). El keystore y su contraseña no están en Git; los guarda el propietario y son imprescindibles para actualizar la app o subirla a Google Play.
- APK 1.0.0 firmado y verificado con `apksigner`. Pendiente: instalarlo y probarlo en el móvil (sin barra de direcciones, login, push) y, si se quiere, publicar en Google Play (AAB + cuenta de desarrollador) y automatizar el build con GitHub Actions.

**Botones del deslizamiento al primer toque (v1.21.5):**
- Un toque poco después de soltar el deslizamiento llegaba al botón (`pointerdown`/`pointerup`) pero Chrome no generaba el `click`, así que «Eliminar» no respondía a la primera. Reproducido con emulación táctil (Pixel 7): fallaba si se tocaba antes de ~200 ms. Hook `useReliableTap` (acción al levantar el dedo si no se ha movido más de 10 px, sin doble ejecución con el clic posterior; ratón y teclado siguen con el clic) en los botones de `SwipeableTicketCard` y `SwipeableShareCard`. Pendiente de confirmar en el móvil.

**Entorno de pre-producción preparado (v1.21.4):**
- Proyecto Supabase `lpwhggayqccsmszijmqj` (plan gratuito; se pausa tras 7 días sin uso) con las 45 migraciones y las 4 Edge Functions de producción. Vercel: las variables `VITE_SUPABASE_*` de *Preview* apuntan a staging (Production y Development siguen en producción) y `dev.misdecimos.es` sirve la rama `develop`.
- Migración `20261204100000_environment_aware_push_and_avatar`: `app_project_url()` / `app_anon_key()` leen la URL y la clave anon del proyecto desde Vault (secretos `app_project_url`, `app_anon_key`, creados solo en staging) con los valores de producción por defecto; el trigger de push y `guard_client_profile_write` ya no llevan la URL de producción escrita. Probado en producción en transacción revertida (avatar propio aceptado, ajeno rechazado, `app_anon_key` denegada a `authenticated`).
- Pendiente en staging (cuando se quiera usar): secretos VAPID de `send-push`, *Site URL* / *Redirect URLs* de Auth (`https://dev.misdecimos.es/**`, previews) y Google OAuth si se quiere. Staging no tiene usuarios ni datos.

**Deslizar tarjetas fiable (v1.21.3):**
- Hook compartido `useSwipeGesture` para `SwipeableTicketCard` y `SwipeableShareCard`. Causas corregidas: el gesto se ignoraba si empezaba sobre un botón interno y dejaba datos del gesto anterior; al soltar se leía la posición de un render atrasado (en móvil cerraba la tarjeta); el bloqueo horizontal exigía 1,2× más horizontal. Ahora escucha en captura, guarda la posición en una ref y decide con `resolveSwipeRelease` (posición proyectada con la velocidad; abierta solo puede quedarse o cerrarse). Reproducido y comprobado en Chromium con emulación táctil (Pixel 7): antes fallaban el gesto desde un botón, el rápido y el diagonal; ahora funcionan. Pendiente de confirmar en el móvil.

**Firmas en tiempo real y ajustes de certificación (v1.21.2):**
- Migración `20261204000000_realtime_signatures`: `ticket_certifications`, `ticket_handwritten_signatures` y `ticket_legal_events` añadidas a la publicación `supabase_realtime` (Realtime respeta su RLS de lectura). `TicketDetailPage` recarga al recibir cambios de las tres.
- Certificado digital a la izquierda; declaración visible solo tras firmar; firma manuscrita sin casilla (el texto se muestra antes de firmar); selector de décimos a la izquierda.

**AutoFirma Android, escudos y renuncia firmada (v1.21.1):**
- Tras v1.21.0, AutoFirma en Android llegaba al servidor pero fallaba con «Message digest doesn't match»: firmaba otros bytes que el UTF-8 del documento. `verify-signature` (versión 4) prueba codificaciones deterministas del mismo documento (UTF-8, base64/base64url del `dat`, decodificación estándar del base64url, Latin-1, CRLF). Con firma implícita exige que el contenido embebido sea el documento y verifica en modo separado; antes pkijs daba prioridad al contenido embebido y habría aceptado la firma de otro documento. Si no coincide, registra en los logs de la función el digest firmado y los hashes de cada candidato (sin datos personales). Pendiente de confirmar en el Android del propietario; si vuelve a fallar, mirar la línea `verify-signature digest:` en los logs.
- Reparto: escudo solo para quien ha firmado (`computeSignedParties`). «Aceptar y devolver» sobre participación firmada con certificado abre la renuncia firmada. Sin SHA en la cabecera de la foto.

**Firmas y AutoFirma en Android (v1.21.0):**
- Lista única «Firmas» en Certificación (propietario, partícipes e invitaciones, con etiquetas Manuscrita/Certificado y miniatura del trazo). La firma manuscrita acepta la foto del escáner.
- AutoFirma en Android fallaba en `verify-signature` («Failed to decode base64» en los certificados adjuntos, visto en los registros del 03-12-2026). La app envía ahora base64 limpio y el servidor (versión 3) decodifica de forma tolerante e ignora certificados adjuntos ilegibles. Pendiente de confirmar en el Android del propietario.

**Varios décimos del mismo número (v1.20.0):**
- Columna `tickets.decimo_count` (1–10, fija tras el alta); `ticket_price` y `prize_amount_cents` son totales. `create_ticket` recibe `p_decimo_count` y multiplica el precio; `check-prizes` (v14) multiplica el premio por décimo por la cantidad. Migración `20261203230000_ticket_decimo_count`, probada en transacción revertida (cantidades 0 y 11 rechazadas, alta de 1 y 3 décimos y premio × 3 correctos).
- Reparto en porcentaje del conjunto con botones «N décimos» en Porcentaje manual. La vista previa de una invitación (código o QR) aún no muestra la cantidad. Pendiente de probar en el móvil con las dos cuentas de prueba.

**Certificación y reparto (v1.19.0):**
- Pestaña Certificación con *Foto del décimo* y una sección única *Certificar* (firma manuscrita o certificado digital), textos nuevos («tener en propiedad», «Firma manuscrita del propietario») también en el PDF; tras añadir un décimo se vuelve al listado con un aviso breve; «¿Te incluye?» en Partes iguales.
- La regla «el partícipe firma después del propietario» es de la app; el servidor no la exige (decidir si se refuerza en `verify-signature` y en las firmas manuscritas). Pendiente de probar en el móvil con las dos cuentas de prueba.

**Escáner (v1.18.0):**
- Cámara trasera principal, 1920×1080 con mínimo 1280×720, autoenfoque continuo, zoom inicial 1.5x con botón 1x/1.5x/2x, linterna, solo formatos QR/Code 128/ITF/Code 39 y pasada de lectura a resolución real. Probado en Chromium con cámara simulada (código ITF de décimo grande y pequeño, y QR de invitación: lectura en ≤ 3 s; la versión anterior no leía esos códigos ITF). Pendiente: probar en un Samsung real con Chrome y Brave (Brave puede no tener `BarcodeDetector`; entonces lee con ZXing) y confirmar que Chrome Android expone `zoom` sin pedir permiso extra.

**Textos e instalación (v1.17.1):**
- Oferta de instalación al pulsar «Verificar y entrar» (sustituye al aviso tras iniciar sesión), escudo de firma en el listado, textos de certificación y escáner, y números sin «#». Migración `20261203100000_notification_texts_without_hash` (solo textos de 3 funciones de avisos; reversible con su bloque `-- ROLLBACK:`), comprobada en transacción revertida: los avisos se siguen creando y el trigger de Web Push no cambia.

**Acceso con Google (v1.17.0):**
- Configurado en Google Cloud y Supabase (proveedor activo, comprobado el 02-12-2026). La pantalla de Google muestra el dominio del proyecto de Supabase (`xmdghpyfrblmtjtevtru.supabase.co`) salvo que se contrate un dominio propio para Supabase Auth.
- Pendiente: prueba real en Android y en iPhone (Safari) y la vinculación con una cuenta existente del mismo correo. Las Redirect URLs de Supabase deben admitir `https://www.misdecimos.es/**` para volver a rutas como `/invite/…`.
- El correo de contacto legal `privacidad@misdecimos.es` necesita recibir correo (p. ej. Email Routing de Cloudflare hacia el buzón del titular). Los textos legales son genéricos: conviene revisarlos.

**Mantenimiento:**
- Historial de migraciones de Supabase reparado el 03-12-2026: las 40 migraciones del repositorio figuran registradas con el nombre de su archivo.
- API de El País revisada el 02-12-2026 (responde `busqueda={"error":1}` antes del sorteo, ~0,35 s). Queda confirmar con datos reales el día del sorteo (22-12-2026 desde las 09:00) que `premio` llega en euros por décimo.
- Fuente de respaldo (v1.16.0): JSON de NumerosLoteriaNavidad (https://github.com/pclemente/NumerosLoteriaNavidad, a partir de RTVE). Proyecto de un particular, activo (preparado para Navidad 2026 y El Niño 2027 el 30-11-2026), sin licencia ni compromiso de servicio. Conviene avisar a su autor de que lo usamos. Retraso esperado el día del sorteo: 5–20 min.
- Histórico (v1.18.6): la pedrea de Navidad 2020, 2021, 2022, 2024 y 2025 sale de las listas oficiales de SELAE (PDF `SM_LISTAOFICIAL.A<año>.S102`). Con ellas el motor reproduce la lista oficial completa sin ninguna diferencia en los 100.000 números de cada año (14.000.000 € por serie). El listado de RTVE usado antes para 2024 y 2025 tenía decenas de números mal transcritos. Quintos de 2023 corregidos en la v1.18.5. En El Niño 2020 la terminación 967 salió dos veces y cobra dos veces.
- Pendiente: contrastar la pedrea de Navidad 2023 (sacada del listado de RTVE; cuadra con los 14.000.000 € por serie) con la lista oficial `SM_LISTAOFICIAL.A2023.S102`. El 2.º premio de El Niño no cobra el reintegro: la lista oficial verificada de 2026 tampoco se lo paga al 1.º, y RTVE se lo pagaba por error al 89634 de 2024.
- `npm run lint`: 0 errores y 0 avisos desde la v1.18.3 (las funciones que usan los efectos se leen de una referencia con su última versión, sin cambiar cuándo se ejecutan).
- Escáner bajo demanda (v1.18.3): `vendor-scanner` (335 KB) ya no está en la carga inicial; se precarga en reposo y Workbox lo guarda para uso sin conexión. Probado con cámara simulada (décimo ITF grande y pequeño ≤ 0,7 s, QR 0,4 s, reapertura y fallo de descarga con reintento). Pendiente de confirmar en el móvil real.
- `VAPID_SUBJECT` de `send-push`: el secret de Supabase y el valor por defecto del código son `https://www.misdecimos.es` desde el 03-12-2026. Los tags `v1.12.2`–`v1.18.5` se subieron a GitHub el mismo día.
- Revisado el 03-12-2026: el proyecto antiguo de Vercel `lotoshare-web` ya no existe y Resend envía sin problema desde `noreply@misdecimos.es`.
