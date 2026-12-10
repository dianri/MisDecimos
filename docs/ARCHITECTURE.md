# ARCHITECTURE.md — Arquitectura Técnica de MisDecimos

Documento de referencia para el modelo de datos, funciones transaccionales y subsistemas de MisDecimos.

---

## 1. Diagrama Entidad-Relación (ER)

```mermaid
erDiagram
    auth_users ||--|| profiles : "id = auth.users.id"
    profiles ||--o{ tickets : "owner_id"
    profiles ||--o{ ownership_shares : "user_id"
    profiles ||--o{ pending_invites : "created_by / accepted_by_user_id"
    profiles ||--o{ ticket_archive_hides : "user_id"
    profiles ||--o{ audit_events : "actor_id / target_user_id"
    profiles ||--o{ notifications : "user_id"
    profiles ||--o{ web_push_subscriptions : "user_id"

    draw_templates ||--o{ tickets : "template_id"
    tickets ||--o{ ownership_shares : "ticket_id (CASCADE, REPLICA IDENTITY FULL)"
    tickets ||--o{ pending_invites : "ticket_id (CASCADE, REPLICA IDENTITY FULL)"
    tickets ||--o{ ticket_archive_hides : "ticket_id (CASCADE)"
    tickets ||--o{ audit_events : "ticket_id (SET NULL)"
    tickets ||--o{ notifications : "ticket_id (SET NULL)"
    tickets ||--o| ticket_certifications : "ticket_id (CASCADE)"
    tickets ||--o{ ticket_legal_events : "ticket_id (CASCADE)"
    tickets ||--o{ ticket_handwritten_signatures : "ticket_id (CASCADE)"
    tickets ||--o{ ticket_user_notes : "ticket_id (CASCADE, RLS user_id = auth.uid())"
    ownership_shares ||--o{ ticket_legal_events : "participation_id (SET NULL)"
    ownership_shares ||--o{ ticket_handwritten_signatures : "participation_id (SET NULL)"

    profiles {
        uuid id PK
        text display_name
        text email
        text phone
        text avatar_url
        boolean push_enabled
        timestamptz terms_accepted_at
        text terms_version
        timestamptz created_at
        timestamptz updated_at
    }

    draw_templates {
        uuid id PK
        text draw_type
        int year
        text name
        numeric default_price
        text template_image_url
        jsonb overlay_config
        boolean is_active
        timestamptz created_at
    }

    tickets {
        uuid id PK
        uuid owner_id FK
        varchar number
        varchar serie
        varchar fraccion
        text draw_type
        text draw_name
        date draw_date
        numeric ticket_price
        int decimo_count
        text barcode_raw
        uuid template_id FK
        text status
        bigint prize_amount_cents
        timestamptz last_checked_at
        text check_source
        text origin
        timestamptz created_at
        timestamptz updated_at
    }

    ticket_user_notes {
        uuid id PK
        uuid ticket_id FK
        uuid user_id FK
        text notes
        timestamptz created_at
        timestamptz updated_at
    }

    ownership_shares {
        uuid id PK
        uuid ticket_id FK
        uuid user_id FK
        numeric percentage
        text role
        text status
        text custom_label
        timestamptz shared_at
        boolean waiver_requested
        timestamptz waiver_requested_at
        boolean prize_paid_confirmed
        timestamptz prize_paid_confirmed_at
        timestamptz created_at
        timestamptz updated_at
    }

    pending_invites {
        uuid id PK
        uuid ticket_id FK
        uuid created_by FK
        text label
        text custom_label
        numeric percentage
        uuid invite_token UK
        varchar short_code
        text status
        timestamptz shared_at
        uuid accepted_by_user_id FK
        timestamptz accepted_at
        timestamptz created_at
        timestamptz updated_at
    }

    ticket_archive_hides {
        uuid ticket_id PK,FK
        uuid user_id PK,FK
        timestamptz hidden_at
    }

    audit_events {
        uuid id PK
        uuid ticket_id FK
        uuid actor_id FK
        uuid target_user_id FK
        text action
        numeric percentage
        jsonb metadata
        timestamptz created_at
    }

    notifications {
        uuid id PK
        uuid user_id FK
        uuid ticket_id FK
        text type
        text title
        text body
        text action_url
        jsonb metadata
        boolean is_read
        timestamptz created_at
    }

    web_push_subscriptions {
        uuid id PK
        uuid user_id FK
        text endpoint UK
        text p256dh
        text auth
        text platform
        text user_agent
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }

    ticket_certifications {
        uuid id PK
        uuid ticket_id UK,FK
        uuid custodian_user_id FK
        text status
        text photo_path
        text photo_sha256
        text custodian_name
        text custodian_nif
        text cert_issuer
        text cert_serial
        text cert_method
        text signature_b64
        text payload_sha256
        text verification_code UK
        timestamptz signed_at
    }

    ticket_legal_events {
        uuid id PK
        uuid ticket_id FK
        uuid participation_id FK
        uuid actor_user_id FK
        text event_type
        text actor_name
        text actor_nif
        text cert_issuer
        text cert_serial
        text cert_method
        text signature_b64
        text payload_sha256
        numeric share_percentage
        numeric share_amount
        jsonb metadata
        timestamptz created_at
    }

    ticket_handwritten_signatures {
        uuid id PK
        uuid ticket_id FK
        uuid participation_id FK
        uuid signer_user_id FK
        text signer_role
        text full_name
        text nif
        text phone
        text photo_path
        text photo_sha256
        text signature_image_b64
        text signature_sha256
        text user_agent
        text verification_code UK
        timestamptz signed_at
    }

    autofirma_sessions {
        text id PK
        text dat
        timestamptz created_at
    }
```

---

## 2. Catálogo de Funciones RPC (`SECURITY DEFINER`)

Todas las operaciones que mutan porcentajes, estados de décimos o invitaciones se ejecutan de manera atómica con `SET search_path = public, auth`:

| Función RPC | Parámetros Principales | Descripción y Efecto Atómico |
| :--- | :--- | :--- |
| `create_ticket` | `p_number, p_serie, p_fraccion, p_draw_type, p_draw_name, p_draw_date, p_ticket_price, p_barcode_raw, p_template_id, p_origin, p_decimo_count` (1–10, por defecto 1; v1.20.0) | Guarda `ticket_price = p_ticket_price × p_decimo_count` y `decimo_count`. Crea el décimo, asigna cuota del 100% al propietario en `ownership_shares`, registra evento en `audit_events` y genera notificación interna. |
| `create_manual_participation` | `p_ticket_id, p_percentage, p_label` | Sin permiso para la app desde la v1.35.0 (solo partes iguales). Valida que el llamante sea el propietario, resta `p_percentage` de su cuota, genera un `short_code` numérico aleatorio único de 6 dígitos y crea el registro en `pending_invites`. |
| `create_equal_split_participations` | `p_ticket_id, p_parts_count, p_owner_participates` | Cancela invitaciones pendientes previas restituyendo cuotas, reparte a partes iguales con las partes truncadas a centésimas (v1.38.0): el resto lo guarda el propietario, participe o no, y la app no lo muestra (`visibleOwnerPercent`); genera las invitaciones pendientes. |
| `cancel_pending_invite` | `p_invite_id, p_mode` | Cambia la invitación a `CANCELADA`. `p_mode = 'recuperar'` (por defecto) reintegra su porcentaje al propietario; `'repartir'` lo reparte a partes iguales entre propietario, partícipes aceptados e invitaciones pendientes (no si el décimo ya se comprobó) y avisa con `SHARE_INCREASED` (v1.35.0). Desde la v1.38.0, si el reparto es igualitario, `'repartir'` recalcula todas las partes desde cero (`trunc(total / personas, 2)`, resto al propietario) para que no se acumulen centésimas. Desde la v1.36.0 el PDF del acuerdo lee su `audit_events` (`PARTICIPACION_CANCELADA`, `PARTICIPACION_RECHAZADA`) para el anexo cronológico (`buildShareChangeHistory`). |
| `equalize_ticket_shares` | `p_ticket_id` | v1.39.0. Solo el propietario y con el reparto abierto (`is_ticket_sharing_closed` falso). Iguala participaciones aceptadas e invitaciones pendientes: el propietario entra en el reparto si tiene ≥ 0,10 %, cada parte es `trunc(total / personas, 2)` y el resto queda al propietario. Falla si ya es igual o no hay participaciones. Avisa a cada partícipe cuyo % cambia (`SHARE_INCREASED` / `SHARE_DECREASED`), registra `REPARTO_IGUALADO` (anexo del PDF vía `buildShareChangeHistory`) y no exige volver a firmar. Devuelve `{each_percentage, owner_percentage, recipients}`. En la app se ofrece deslizando la tarjeta del propietario cuando `needsEqualization` (sharingRules) lo indica. |
| `delete_own_ticket` | `p_ticket_id`, `p_from_archive` | v1.39.2. Borra un décimo propio verificando en servidor: existe, eres propietario, no está `LIQUIDADO` y no tiene participaciones aceptadas de otros; con `p_from_archive` tampoco invitaciones pendientes («Los décimos compartidos no se pueden eliminar de archivados.»). Comprueba que se borra exactamente una fila (antes el `delete` directo con la política `tickets_delete` podía no borrar nada sin error y la app decía «eliminado»). Solo `authenticated`. |
| `can_edit_ticket_details` / `update_ticket_details` | `p_ticket_id` / `p_ticket_id, p_number, p_serie, p_fraccion, p_draw_type, p_draw_name, p_draw_date, p_decimo_count` | v1.38.0: el propietario edita los datos del décimo mientras no haya participaciones aceptadas, firmas (`ticket_certifications`, `ticket_handwritten_signatures`, `ticket_legal_events`) ni comprobación. Valida los campos, conserva el precio por décimo, borra `barcode_raw` si cambia el número y registra `DECIMO_EDITADO`. `guard_client_ticket_update` no cambia: la app sigue sin poder escribir esas columnas. |
| `is_ticket_sharing_closed` / `create_regenerated_invite` | internas | v1.35.0, sin permiso para la app. La primera indica si el décimo ya se comprobó (no se puede compartir); la segunda crea la invitación del mismo porcentaje tras un rechazo o una renuncia (`pending_invites.regenerated_from`). |
| `accept_pending_invite` | `p_code_or_token, p_confirm` | Con `p_confirm = false` retorna una vista previa informativa. Con `p_confirm = true`, transfiere la cuota a `ownership_shares` (`ACEPTADA`) a nombre del usuario autenticado, marca la invitación `ACEPTADA` y notifica al propietario. |
| `reject_pending_invite` | `p_code_or_token` | Marca la invitación como `RECHAZADA` y restituye el porcentaje de forma inmediata al propietario. |
| `request_share_waiver` | `p_share_id` | Solo el propietario. Establece `waiver_requested = true` y despacha una notificación de solicitud de renuncia al participante. |
| `respond_share_waiver` | `p_share_id, p_accept` | El participante responde. Si acepta, su cuota pasa a 0%, estado `RENUNCIADA`, y el porcentaje se le devuelve al propietario. Si rechaza, cancela la solicitud manteniendo la cuota. |
| `renounce_own_participation` | `p_share_id` | Permite al participante con cuota aceptada renunciar voluntariamente a ella mientras no esté liquidado ni premiado pendiente. Su cuota pasa a 0%, estado `RENUNCIADA`, se reintegra al propietario, genera auditoría `RENUNCIA_VOLUNTARIA_PARTICIPANTE` y notifica al custodio. |
| `record_ticket_prize_check` | `p_ticket_id, p_prize_amount_cents, p_check_source, p_list_status, p_checked_by` | **Solo `service_role`** (la invoca `check-prizes`). Verifica que `p_checked_by` es depositario o partícipe aceptado, actualiza el premio, marca `VALIDADO` si estaba `PENDIENTE` y registra `PREMIO_COMPROBADO`. Solo si es la primera comprobación o cambia el importe, avisa sin duplicados a partícipes aceptados, depositario y quien comprueba (`PRIZE_WON` con premio, `PRIZE_CHECKED` sin premio o corrección). La sobrecarga antigua de 4 parámetros queda sin permisos para usuarios. |
| `notify_custody_signed` | `p_ticket_id, p_method, p_verification_code` | Solo el depositario. Comprueba que existe su firma de custodia (`digital` en `ticket_certifications` o `handwritten` en `ticket_handwritten_signatures`) con ese código y avisa (`CUSTODY_CERTIFIED`) a los partícipes aceptados. Idempotente por código. |
| `request_custody_signature` | `p_ticket_id` | Solo un partícipe aceptado (no depositario). Envía al depositario `CUSTODY_SIGN_REQUEST`; no duplica si ya tiene una solicitud suya sin leer. |
| `is_user_related_to_ticket` | `p_ticket_id, p_user_id` | Auxiliar de RLS: depositario o partícipe aceptado del décimo. |
| `request_payout_confirmation_reminder` | `p_ticket_id` | Permite enviar un recordatorio formal de cobro (`SOLICITUD_VALIDAR_COBRO`) a participantes pendientes o al propietario. |
| `confirm_prize_received` | `p_ticket_id` | El participante o custodio confirma recepción de su cobro. Si todos los cotitulares activos han confirmado, conmuta el estado del décimo a `LIQUIDADO`. |
| `set_owner_prize_collected` | `p_ticket_id, p_collected` | Solo el depositario y con premio. Marca o desmarca el cobro de su parte, pasa a `LIQUIDADO`/`VALIDADO` si no hay terceros (participaciones aceptadas ni invitaciones pendientes) y registra `COBRO_PREMIO_CONFIRMADO` / `COBRO_PREMIO_DESMARCADO` en auditoría. |
| `mark_all_notifications_read` | - | Marca de forma masiva todas las notificaciones pendientes del usuario autenticado como leídas (`is_read = true`). |
| `toggle_archive_ticket` | `p_ticket_id, p_archive` | Gestiona el registro en `ticket_archive_hides` para ocultar o desocultar el décimo en la vista del usuario llamante. |

### Políticas de Seguridad y Aislamiento RLS (Row Level Security)

- **`profiles` (v1.18.1):** `SELECT` solo del propio perfil y de los usuarios con los que se comparte décimo (`can_view_profile`), y solo de las columnas `id, display_name, avatar_url, created_at, updated_at`. El correo y el teléfono propios se leen con la RPC `get_my_profile()`; por eso las consultas de la app enumeran columnas (nunca `select('*')` sobre `profiles`). Los perfiles los crea `handle_new_user`; `trg_guard_client_profile_write` limita los cambios a nombre, teléfono, foto (Storage propio o Google), `push_enabled` y términos, con valores validados.
- **Escrituras solo del servidor (v1.18.1):** sin `INSERT` de clientes en `audit_events` ni `notifications`; de una notificación la app solo cambia `is_read` (`trg_guard_client_notification_update`). Firmas manuscritas, certificaciones y eventos legales pasan por triggers `guard_client_*_limits` (formato `data:image/...;base64`, longitudes) y las etiquetas y datos del décimo tienen `CHECK` de longitud.
- **CSP (v1.18.1):** `vercel.json` envía `Content-Security-Policy` con `script-src 'self'` (el tema inicial se aplica desde `public/theme-init.js`, sin scripts en línea), conexiones solo con Supabase (`https`/`wss`), imágenes propias, de Supabase y de Google, y `frame-ancestors 'none'`. Un dominio externo nuevo (API, CDN, imágenes) debe añadirse ahí. `push-sw.js` solo abre rutas del propio origen.
- **`pending_invites` (Privacidad Estricta de Códigos PIN y Tokens):**
  - La política `pending_invites_select` permite el acceso `SELECT` únicamente a:
    1. El propietario del décimo (`created_by = auth.uid() OR is_ticket_owner(ticket_id)`).
    2. El usuario que ya aceptó esa invitación concreta (`accepted_by_user_id = auth.uid()`).
  - Ningún otro participante del décimo (`ownership_shares`) puede consultar ni listar invitaciones en estado `PENDIENTE` ni obtener códigos PIN o tokens por API directa.
  - Las operaciones de previsualización y canje de invitaciones (`accept_pending_invite` y `reject_pending_invite`) operan mediante funciones RPC transaccionales `SECURITY DEFINER` con `search_path = public, auth`, permitiendo validar y canjear códigos PIN de 6 dígitos sin requerir permisos `SELECT` directos sobre la tabla por parte del invitado.
- **Storage Privado (`ticket-certifications`) y Tablas Legales:**
  - **Bucket `ticket-certifications`:** Privado (máx. 5 MB, `image/jpeg`, `image/png`, `image/webp`). Solo accesible por el propietario o cotitulares del décimo.
  - **`ticket_certifications`:** Relación `1:1` con `tickets`. `INSERT` exclusivo del propietario; `DELETE` bloqueado por RLS si existen participaciones de terceros en estado `ACEPTADA`.
  - **`ticket_legal_events`:** Registro *append-only* protegido por trigger `trg_ticket_legal_events_immutable` (bloquea `UPDATE`/`DELETE`).
  - **`ticket_handwritten_signatures`:** Desde la v1.35.0, firma única del custodio por décimo (índice parcial `ticket_handwritten_signatures_custodian_unique`) y, desde la v1.36.0, una sola firma por participación (el trigger `guard_client_handwritten_signature_insert` rechaza otra con *«Ya has firmado esta participación»*, aunque haya aumentado el porcentaje; entre v1.35.0 y v1.36.0 se admitía otra si aumentaba y esas firmas se conservan); RLS de lectura para propietario y cotitulares.
  - **Trigger de Blindaje de Renuncias (`trg_guard_signed_participation_renounce`):** Trigger `BEFORE UPDATE` sobre `public.ownership_shares` (`guard_signed_participation_renounce()`). Ignora filas ya renunciadas o que no pasen a `RENUNCIADA`; si existe `PARTICIPATION_SIGNED` con `signature_b64` y `cert_serial` estrictamente para `participation_id = NEW.id` (ignorando eventos huérfanos `NULL`), exige la existencia de un evento posterior `PARTICIPATION_RENOUNCED` firmado electrónicamente para ese mismo `NEW.id` antes de permitir la transición.

---

## 3. Arquitectura PWA y Web Push VAPID

### Ciclo de Vida y Auto-Actualización Global (`autoUpdate` + `/version.json`)
- **Estrategia Workbox:** `registerType: 'autoUpdate'`, `skipWaiting: true`, `clientsClaim: true` y `cleanupOutdatedCaches: true`.
- **Manifiesto de Versión (`/version.json`):** Un plugin de Vite en `vite.config.ts` genera `dist/version.json` (`{ version, builtAt }`) en cada `vite build` y lo sirve sin caché en desarrollo.
- **Hook Global (`useAutoAppUpdate` en `src/App.tsx`):** Comprueba `registration.update()` y consulta `/version.json?t=...` (`cache: 'no-store'`) al arrancar, al volver a primer plano (`visibilitychange` -> `visible`) y cada 5 minutos.
- **Recarga Automática Segura en Major/Minor (`versionUpdateHelper.ts`):** Cuando sube el dígito **Major** o **Minor** (`requiresAutomaticReload`), o cuando el Service Worker emite `controllerchange`, la app recarga limpiamente conservando la sesión (`localStorage`). Antes de recargar muestra un toast breve (*«Actualizando Mis Décimos a la versión X.Y.Z...»*, `800 ms`) y respeta un guardia anti-bucle de `30 000 ms` en `sessionStorage`, bloqueando la recarga si hay algún modal abierto (`hasActiveModal`) o un input activo.
- **Depuración Manual:** El modal de diagnóstico del componente `<VersionBadge />` mantiene la capacidad de inspeccionar el commit, versión y fecha de compilación, detecta si hay una versión remota más reciente y ofrece un botón directo de purga forzada (`navigator.serviceWorker.getRegistrations().unregister()` + borrado de `window.caches`).
- **Reescritura SPA en Vercel y Fallback del Service Worker (`vercel.json` y `vite.config.ts`):** `vercel.json` redirige todas las rutas de navegación profunda (`/invite/...`, `/reclamar/...`, `/billetes/...`, `/auditoria`, etc.) a `/index.html` (`source: "/(.*)" -> "/index.html"`) manteniendo activos estáticos, `sw.js`, `manifest.webmanifest` y `/version.json`, y aplica `Cache-Control: no-store, no-cache, must-revalidate` sobre `/version.json` e `/index.html`, además de cabeceras de seguridad en todas las rutas (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` con cámara solo para la propia app). En paralelo, Workbox define `navigateFallback: '/index.html'` con `navigateFallbackDenylist` para `/version.json`, `/assets/`, `/sw.js` y `/workbox-*.js`.
- **Bloqueo Local con Huella WebAuthn y Código de Respaldo (`biometricLockHelper.ts`, `pinFallbackHelper.ts`, `BiometricLockScreen.tsx`, `SecurityLockSetupModal.tsx`, `App.tsx`):** Protección opcional por usuario y dispositivo guardada en `localStorage` (`misdecimos_biometric_lock_${userId}` y `misdecimos_biometric_pin_${userId}`).
  - **Huella (llave de acceso):** el `rpId` es `misdecimos.es` en el dominio de producción y en sus subdominios (`resolveWebAuthnRpId` en `appDomain.ts`), así la misma llave vale en `misdecimos.es` y `www.misdecimos.es`; en localhost no se envía y en otros hosts (previews de Vercel) se usa el propio hostname. Las llaves creadas en el dominio anterior (`misdecimos.dianrie.com`) no sirven en el nuevo. Se registra con `authenticatorAttachment: 'platform'`, `userVerification: 'required'` y `residentKey: 'required'` (llave descubrible). La verificación **no envía `allowCredentials`**: en Chrome para Android una petición con llave concreta va por Google Play Services y no consulta a gestores de terceros (Bitwarden), mostrando *«No hay llaves de acceso disponibles»*; sin lista, Credential Manager ofrece las llaves de todos los gestores. No hay validación de firma en servidor (solo verificación de usuario), así que no restringir la llave no reduce la seguridad. Las llamadas a `navigator.credentials` se hacen en el mismo tick del toque (*Transient User Activation*), un `AbortController` global cancela la petición anterior y, si había una en curso o se canceló hace menos de `500 ms`, espera ese margen antes de lanzar la nueva (Android rechaza peticiones solapadas; la espera cabe en la activación por gesto). Tiempo máximo WebAuthn de `60 s` (Bitwarden puede pedir desbloquear la caja fuerte) y liberación de la UI a los `65 s`. `NotReadableError` (Android sin servicio de llaves activo, p. ej. «Ninguno» tras desinstalar o migrar un gestor) se traduce con los pasos para elegir Google o el gestor instalado en Ajustes. Los errores sin traducción muestran un *Detalle técnico* (`describeWebAuthnError`, «Nombre: mensaje») para diagnóstico.
  - **Código de 4 dígitos:** hash `SHA-256` de `salt:pin` con salt aleatorio por usuario (`crypto.subtle`), comparación en tiempo constante y contador de fallos; al 5.º fallo se borran bloqueo y código y se cierra la sesión. Con solo 10.000 combinaciones, la protección real es el límite de intentos. Si la huella no está disponible, el bloqueo puede funcionar solo con código (`credentialId` vacío).
  - Al abrir la app o volver de segundo plano tras el periodo de gracia de `60 s` (`shouldTriggerBiometricLock`), se superpone `<BiometricLockScreen />` en `z-50`. «Cerrar sesión» desde el bloqueo borra siempre bloqueo y código (`clearAllBiometricSecurityState`).

### Soporte Multi-Plataforma
- **Android:** Notificaciones Web Push estándar mediante el Service Worker vía Chrome/Edge/Firefox.
- **iOS (16.4+):** Requiere que la aplicación sea instalada en la pantalla de inicio ("Añadir a pantalla de inicio" / PWA standalone) para conceder permisos y suscribirse al Notification API mediante el Service Worker.

### Onboarding Inteligente de Permisos Push (`src/hooks/usePushPermissionPrompt.ts`)
- **Estrategia No Intrusiva:** La solicitud de permisos Web Push se gestiona de forma diferida y contextualizada para maximizar la tasa de aceptación sin saturar al usuario:
  - **Disparador 1 (Primera Visita):** Se abre tras 1,5 segundos en la primera sesión (`dismissals === 0`) si el usuario no tiene permisos activos.
  - **Disparador 2 (Notificación Pendiente):** Se abre de forma contextualizada (*"Tienes notificaciones nuevas"*) si existen alertas no leídas (`unreadCount > 0`) y no se ha preguntado en la sesión actual.
- **Límite de 3 Cancelaciones:** Se almacena el contador `misdecimos_push_prompt_dismissals_${userId}` en `localStorage` con bloqueo de sesión en `sessionStorage`. Si el usuario descarta 3 veces el diálogo o si el navegador tiene el permiso en `denied`, no se vuelve a preguntar de forma automática.
- **Aviso de Descarte:** Al pulsar *"Ahora no"* o cerrar el modal, se muestra un aviso flotante de 5 segundos con acceso directo para gestionar las alertas en **Perfil**. Al activar manualmente el interruptor en `ProfilePage.tsx`, el contador de descartes se restablece automáticamente a 0.

### Instalador y Guía PWA Multiplataforma (`src/hooks/usePwaInstallPrompt.ts` y `<PwaInstallBanner />`)
- **Oferta al entrar (v1.17.1):** `AppShell` ya no lanza el banner tras iniciar sesión. `LoginPage` abre `<InstallAppOfferModal />` al pulsar «Verificar y entrar» si `shouldOfferInstallAtLogin` (`src/lib/pwaPromptDecision.ts`) lo permite: no *standalone*, sin app detectada por `getInstalledRelatedApps` y sin la marca `misdecimos_login_install_offer_never`. Instalar usa `usePwaInstall().installApp()`; sin diálogo nativo, la verificación del código continúa al cerrar la guía.
- **Detección de Entorno Standalone:** Comprueba de forma combinada `display-mode: standalone`, `(navigator as any).standalone === true`, referrers `android-app://` y la persistencia en `localStorage` (`misdecimos_pwa_installed`). Si la app ya está instalada, anula cualquier aviso automático.
- **Detección de Plataforma y Adaptación Visual:**
  - `chromium`: Android (Chrome, Edge, Samsung Internet, Brave) y navegadores de escritorio Chromium. Captura a nivel global el evento `beforeinstallprompt` y escucha `appinstalled`. Dispone del botón directo de instalación en un clic (`deferredPrompt.prompt()`).
  - `ios`: iPhone, iPod e iPadOS (incluyendo iPadOS que reporta `MacIntel` con pantalla multitáctil `maxTouchPoints > 1`). Despliega guía visual con iconos paso a paso: compartir (`Share`) → *"Añadir a pantalla de inicio"* (`PlusSquare`) → *"Añadir"*.
  - `macos-safari`: Safari de escritorio en macOS. Muestra instrucciones guiadas para anclar al Dock mediante *Archivo → Añadir al Dock...*.
  - `desktop-other`: Otros navegadores de escritorio (como Mozilla Firefox). Ofrece orientación para instalar desde la barra de direcciones o menú del navegador.
- **Regla de Frecuencia Estricta (Máximo 3 Apariciones):**
  - Almacena en `localStorage` la clave `misdecimos_pwa_install_prompt_count`.
  - Dispone de bloqueo de sesión en `sessionStorage` (`misdecimos_pwa_prompt_shown_session`) para mostrarlo como máximo una única vez por sesión.
  - Se activa con un retardo de 2,5 segundos tras cargar la app únicamente si no hay modales en primer plano (`PushPermissionModal` o vistas de billete).
  - Al descartar (`dismiss()`), incrementa el contador en `+1`. Cuando alcanza `3`, no vuelve a mostrarse de forma automática jamás.
- **Invocación Manual en Perfil:** La sección *"Instalar aplicación en tu dispositivo"* en `ProfilePage.tsx` permanece siempre accesible e ignora el límite de 3 avisos, abriendo de forma inmediata el instalador correspondiente.
- **Soporte de Navegación Nativa:** Integrado con `useModalBackHandler` (`modalKey: 'pwa_install_banner'`) y presentado a nivel `z-50` sobre `BottomNav` con padding seguro para la barra de inicio (`env(safe-area-inset-bottom)`).

### Navegación Nativa Android y Gestión de Historial (PWA Anti-Cierre)
- **Gestor Global (`src/hooks/useAndroidBackNavigation.ts`):**
  - Controla el evento `window.onpopstate` para sincronizar las vistas internas (`/`, `/billetes/:id`, `/alertas`, `/auditoria`, `/perfil`) con el botón o gesto físico de retroceso de Android sin depender de librerías externas pesadas.
  - **Mecanismo Centinela (`exitGuard: true`):** En la ruta raíz (`/`), se inserta una entrada centinela en la pila de `window.history`. Al pulsar Atrás por primera vez, el evento es interceptado, se muestra un toast flotante en `z-50` (*"Pulsa atrás de nuevo para cerrar la aplicación"*) y se activa una ventana temporal de 2,5 segundos. Si se produce un segundo toque dentro de ese lapso, se permite la salida de la PWA; de lo contrario, el aviso se oculta y la guardia centinela se re-arma de manera automática.
  - **Navegación Interior y Resiliencia Deep-Link:** En pantallas secundarias con historial previo (`idx > 0`), el botón Atrás retrocede de forma natural. Si el usuario ingresó directamente por notificación push o enlace profundo sin historial (`idx === 0`), se redirige de forma transparente a la vista principal `/` en lugar de cerrar la aplicación.
  - **Historial Completo en `BottomNav`:** La navegación entre pestañas no sobrescribe la pila (`replace: true`), permitiendo al usuario volver sobre sus pasos de forma intuitiva.
- **Manejador de Modales y Sheets (`src/hooks/useModalBackHandler.ts`):**
  - Mantiene una pila global de modales activos (`activeModalStack`) y un contador de cierres programáticos (`programmaticBackCount`).
  - Al abrirse cualquier modal (`TicketFormModal`, `CreateParticipationSheet`, `BarcodeScannerModal`, `ShareInviteModal`, `InviteClaimModal`, `CertificateSignModal`, `TicketPhotoCaptureModal`, `PwaInstallBanner`, `VersionBadge`), empuja un estado `{ modalOpen: true, modalKey }` en el historial y se apila en `activeModalStack`.
  - En `TicketDetailPage.tsx`, el parámetro de búsqueda `?tab=certification` (además de `propiedad` e `historial`) se sincroniza de forma bidireccional con `useSearchParams`, `history.state.openTab` y `popstate`.
  - Al recibir `popstate` por pulsación de 'Atrás' físico, solo el modal situado en la cima de la pila responde y se cierra, protegiendo a los modales padre subyacentes.
  - **Prevención de Cierre en Cascada:** Cuando un modal hijo (ej. `BarcodeScannerModal`) se cierra programáticamente por código (tras escanear con éxito o por UI), incrementa `programmaticBackCount` antes de invocar `window.history.back()`, absorbiendo el evento `popstate` y garantizando que el modal padre (`TicketFormModal`) permanezca abierto con los datos precargados.

### Flujo de Suscripción y Envío
1. **Suscripción y Sincronización Silenciosa:** El cliente genera o verifica una suscripción mediante `PushManager.subscribe()` usando la clave pública VAPID expuesta (`VITE_VAPID_PUBLIC_KEY`). En cada arranque de la app o login con `Notification.permission === 'granted'`, `AppShell.tsx` invoca `syncPushSubscription(user.id)` en segundo plano.
2. **Persistencia y RLS:** La suscripción (`endpoint`, `p256dh`, `auth`, `platform`, `user_agent`) se persiste mediante `upsert` en `public.web_push_subscriptions` (con vista alias `public.push_subscriptions`) asociada al usuario autenticado, y se actualiza `profiles.push_enabled = true`.
3. **Trigger Asíncrono en Base de Datos y Deep-Linking:** Al insertarse una notificación en `public.notifications` (por premio, invitación, renuncia o aviso), el trigger PostgreSQL `on_notification_created_send_push` (`trigger_send_push_notification`) extrae `v_ticket_id := coalesce(NEW.ticket_id::text, NEW.metadata->>'ticket_id')` y construye la URL de destino (`/billetes/:id` o fallback `/alertas`). Dispara de forma asíncrona no bloqueante (`pg_net` / `net.http_post`) la Edge Function `send-push` inyectando `ticket_id`, `ticketId`, `notification_id`, `notificationId`, `actionUrl` y las cabeceras `apikey` y `Authorization: Bearer <anon_key>` para superar la autenticación del API Gateway (Kong) más `x-push-secret` (secreto aleatorio guardado en Supabase Vault y leído con `get_send_push_webhook_secret()`, solo `service_role`), omitiendo registros con `type = 'PUSH_TEST'` para prevenir duplicidades.
4. **Despacho VAPID en Edge Function (`send-push` v4):** Salvo en la notificación de prueba (`testPush`, que exige el JWT del usuario y solo se envía a sí mismo), `send-push` rechaza con `401` cualquier llamada sin `x-push-secret` válido o clave `service_role`, de modo que nadie puede enviar push arbitrarios con la clave anónima pública. La función recupera las claves VAPID de los secretos del proyecto (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`) y despacha la notificación a todos los dispositivos activos del usuario destinatario mediante `npm:web-push`. Los campos `ticketId`, `ticket_id`, `notificationId` y `notification_id` se integran en el nivel superior y dentro del objeto `data` del payload push. Devuelve un desglose estructurado `{ success, sent, failed, errors, deactivatedCount }` y desactiva de forma automática suscripciones que devuelvan HTTP 404 o 410 (tokens revocados o expirados).
5. **Recepción en Service Worker (`push-sw.js`):** El Service Worker `push-sw.js` (importado por Workbox en el ciclo `generateSW`) intercepta el evento `push`, parsea el payload JSON o fallback a texto plano, y muestra la alerta con `icon: '/pwa-192x192.png'`, `badge: '/pwa-192x192.png'` y el `tag` específico del ticket. Al pulsar la notificación (`notificationclick`), cierra el aviso y:
   - Si la PWA ya está abierta (en primer plano o segundo plano): enfoca la ventana existente (`client.focus()`), emite un evento `postMessage({ type: 'PUSH_NOTIFICATION_CLICK', url, ticketId, notificationId })` para que React navegue inmediatamente sin recargar ni perder estado, y sincroniza la URL con `client.navigate()`.
   - Si la aplicación estaba cerrada (arranque en frío / cold start): invoca `clients.openWindow(resolvedTarget)`.
6. **Mapeo de Rutas y Marcado Silencioso en el Cliente (`AppShell.tsx` y `useAndroidBackNavigation.ts`):** `AppShell.tsx` escucha los mensajes del Service Worker y, ante `PUSH_NOTIFICATION_CLICK`, navega de forma limpia a `ticketId` o la ruta resuelta mediante `parseRouteFromPath()`, marcando en paralelo la notificación como leída en Supabase (`is_read = true`). El hook de historial reconoce rutas y alias `/billetes/:id`, `/billete/:id`, `/decimos/:id`, `/decimo/:id`, `/tickets/:id`, `/ticket/:id` garantizando que tanto en arranque en frío como en navegación interna se abra `TicketDetailPage` de forma inmediata.

---

## 4. Captura GS1-128 y Motor de Plantillas de Boletos

### Parser de Códigos de Barras SELAE (`src/lib/selaeBarcodeParser.ts`) y Clasificador Unificado (`src/lib/scanPayloadClassifier.ts`)

#### Clasificador Polimórfico de Cargas Escaneadas (`scanPayloadClassifier.ts`)
Para solventar la confusión habitual de los usuarios al utilizar el botón rápido de cámara para escanear tanto décimos físicos como códigos QR de invitación, se implementa una capa de clasificación inteligente previa que categoriza de forma pura e instantánea cualquier contenido leído por el escáner:
- **`kind: 'INVITE'`**: Detecta invitaciones en formatos polimórficos:
  - URLs de invitación: `/invite/`, `/invitacion/`, `/claim/`, `/reclamar/`, y parámetros `token`, `code`, `invite`.
  - Códigos UUID estándar (v4/v1).
  - Códigos PIN alfanuméricos de 6 caracteres (mayúsculas y números legibles sin `0/O`, `1/I`).
  - Cargas útiles JSON con propiedades `inviteCode`, `token`, `pin` o `code`.
- **`kind: 'TICKET'`**: Detecta décimos de Lotería Nacional:
  - Estructura SELAE oficial canónica de 20 dígitos (`1 + 3 + 1 + 2 + 3 + 6 + 4`: juego `5` + sorteo `102`/`002` + año + fracción + serie + número + control) decodificada con confianza alta y autodetección de sorteo y fecha por `parseSelaeBarcode`.
  - Números de 5 dígitos introducidos o escaneados directamente.
- **`kind: 'UNKNOWN'`**: Ante códigos o URLs ajenas, retorna un error comprensible y activa un aviso no intrusivo en el visor de cámara sin interrumpir el flujo del usuario.

#### Visor Unificado y Enrutamiento Multimodal (`BarcodeScannerModal.tsx`)
- **Carga bajo demanda (v1.18.3, `LazyBarcodeScannerModal.tsx`):** `TicketsPage` y `TicketFormModal` usan el envoltorio, que importa el modal (y `html5-qrcode`, chunk `vendor-scanner`) con `import()` la primera vez que se abre y lo precarga con `requestIdleCallback` (o a los 3 s). Desde entonces el modal queda montado como antes (devuelve `null` cerrado y libera la cámara). Si la descarga falla muestra un aviso y reintenta en la siguiente apertura. `qrcode.react` va aparte (`vendor-qrcode`) porque lo usan pantallas que se cargan al inicio.
- Formatos restringidos a los de los décimos y las invitaciones (`QR_CODE`, `CODE_128`, `ITF`, `CODE_39`; desde la v1.18.0 sin `EAN_13`). `useBarCodeDetectorIfSupported: true`: si el navegador tiene `BarcodeDetector` nativo, html5-qrcode lo alterna fotograma a fotograma con ZXing (respaldo JS); si no, usa solo ZXing.
- **Cámara (v1.18.0, `src/lib/scannerCamera.ts`):** tras obtener permiso se enumeran las cámaras y se elige la trasera principal (`pickMainRearCamera`), descartando etiquetas con `ultra`, `wide`, `0.5`, `0.6`, `macro` o `tele` y prefiriendo el índice `camera2` más bajo en Android. Se pide `width {ideal 1920, min 1280}` × `height {ideal 1080, min 720}`. Plan de intentos (`scannerAttemptConstraints`): 0 = cámara elegida en alta resolución; 1 = `facingMode: { ideal: 'environment' }` en alta resolución; 2 = `facingMode` con resolución relajada. La elección se guarda en memoria durante la sesión y se olvida si falla.
- **Ajustes de la pista:** si `getCapabilities()` lo permite se aplica `focusMode: 'continuous'`, un zoom inicial de 1.5x (ajustado al rango y al `step`) y se muestran los botones de zoom (`1x` / `1.5x` / `2x`, cíclico) y linterna (`torch`).
- **Pasada de lectura en alta resolución:** html5-qrcode decodifica un lienzo del tamaño en pantalla del recuadro (~300 px), que emborrona las barras finas. Cada 220 ms el modal recorta la misma zona del vídeo a resolución real (`computeHighResScanRegion`, máx. 1280 px) y la decodifica con el decodificador interno de html5-qrcode (`scanner.qrcode.decodeAsync`; si la API interna no existe, se omite). Un código válido se entrega una sola vez por sesión de cámara (`resolvedSessionRef`).
- Visor con guía apaisada `288 x 144 px` (`w-72 h-36`, 2:1) para el código de barras del décimo y cuadrada `224 px` para el QR de invitación; la zona de lectura de html5-qrcode (`qrbox`) coincide con la guía.
- Banner de aviso flotante (`warningMsg`) temporal (3,5 segundos) ante códigos no reconocidos, manteniendo el visor activo sin cerrar el modal.
- Enrutamiento automático: si se lee un QR de invitación desde el botón rápido de cámara, se redirige de inmediato a `InviteClaimModal` con previsualización reactiva; si se lee un código de barras de décimo desde el escáner de invitaciones, se conmuta limpiamente a `TicketFormModal` precargando los datos del décimo.
- **Ciclo de Vida Resiliente y Recuperación en Segundo Plano:**
  - Estabilización estricta mediante `useRef` de los callbacks externos (`onScanSuccessRef`, `onCloseRef`) para que el ciclo de vida del hardware dependa exclusivamente de `isOpen`, eliminando reinicios espurios al mover el dispositivo, reorientar la pantalla o recibir re-renders del padre.
  - Control de concurrencia mediante `sessionGenerationRef` e `isTransitioningRef` para evitar colisiones ante peticiones simultáneas de montaje/desmontaje.
  - **Limpieza Profunda del Sensor (`forceReleaseCamera`):** Parada y limpieza de la instancia `Html5Qrcode` combinada con la iteración exhaustiva sobre los elementos `<video>` en el DOM para detener forzosamente todas las pistas `MediaStreamTrack` (`track.stop()`) y desacoplar `srcObject`, liberando el sensor de cámara en Android al 100%.
  - **Gestión de `visibilitychange`:**
    - Al pasar a segundo plano (`document.visibilityState === 'hidden'`), se ejecuta `forceReleaseCamera()` de forma silenciosa para ceder el sensor al sistema operativo.
    - Al regresar a primer plano (`document.visibilityState === 'visible'`), se espera 350 ms para permitir la reasignación de hardware y se relanza una sesión limpia de escaneo de forma transparente.
  - **Supervisión de Pistas de Hardware (`track.onended` / `track.onmute`):** Suscripción a eventos de interrupción en las pistas de vídeo activas para detectar si el sistema operativo cortó el flujo, relanzando la cámara automáticamente.
  - **Reintentos Inteligentes y Diagnóstico Visual:** Hasta 2 reintentos con intervalo de 450 ms ante errores transitorios de hardware (`NotReadableError`, `AbortError`). Ocultación del visor de vídeo congelado ante errores y botón *"Reintentar cámara"* con liberación previa garantizada.

- **Estructura Estándar Oficial Definitiva (20 Dígitos: `1 + 3 + 1 + 2 + 3 + 6 + 4`):** Normaliza y decodifica con precisión matemática la secuencia numérica canónica presente en los billetes físicos de Lotería Nacional (Code-128, GS1-128, ITF):

| Segmento | Longitud | Posiciones | Campo decodificado | Ejemplo 1 (`5102502115>0493073567`) | Ejemplo 2 (`5002001002>0880082456`) | Ejemplo 3 (`5102607065>0023205830`) |
| :--- | :---: | :---: | :--- | :--- | :--- | :--- |
| **Juego** | 1 | 0..1 | Identificador SELAE Lotería Nacional (`5`) | `5` | `5` | `5` |
| **Código Sorteo** | 3 | 1..4 | `drawCode` (`102` = Navidad, `002` = El Niño) | `102` (Navidad) | `002` (El Niño) | `102` (Navidad) |
| **Dígito Año** | 1 | 4..5 | `yearDigit` (`fullYear = 2020 + Number(d)`) | `5` → **`2025`** | `0` → **`2020`** | `6` → **`2026`** |
| **Fracción** | 2 | 5..7 | `fraction` / `fraccion` | `02` (Fracción 2ª) | `01` (Fracción 1ª) | `07` (Fracción 7ª) |
| **Serie** | 3 | 7..10 | `series` / `serie` | `115` (Serie 115ª) | `002` (Serie 2ª) | `065` (Serie 65ª) |
| **Número (6 dígitos)** | 6 | 10..16 | `ticketNumber` (`match[5].slice(-5)`) | `049307` → **`49307`** | `088008` → **`88008`** | `002320` → **`02320`** |
| **Control** | 4 | 16..20 | `checkDigits` | `3567` | `2456` | `5830` |

- **Expresión Regular Canónica:** `/(?:01)?5(\d{3})(\d{1})(\d{2})(\d{3})(\d{6})(\d{4})/` admitiendo opcionalmente prefijo GS1 `01` y con fallback de 20 dígitos genéricos `^(\d{1})(\d{3})(\d{1})(\d{2})(\d{3})(\d{6})(\d{4})$`.
- **Autodetección de Tipo y Fecha de Sorteo:**
  - `drawCode === '102'`: Determina automáticamente `drawType = 'NAVIDAD'`, `drawDate = `${fullYear}-12-22`` y `drawName = `Sorteo Extraordinario de Navidad ${fullYear}``.
  - `drawCode === '002'`: Determina automáticamente `drawType = 'EL_NINO'`, `drawDate = `${fullYear}-01-06`` y `drawName = `Sorteo Extraordinario de El Niño ${fullYear}``.
  - Otros sorteos ordinarios: Preserva `drawCode` y `year`, asignando fallback sin bloquear el formulario.
- **Normalización y Resiliencia OCR:** Eliminación previa de cualquier carácter no numérico (`raw.replace(/\D/g, '')`), incluyendo separadores como `>` y prefijos de simbología GS1 (ej. `]C1`), y sustitución de confusiones de caracteres comunes (`O->0`, `I/L->1`, `Z->2`, `S->5`, `B->8`).
- **Compatibilidad de Nombres:** Retorna aliases duales (`number`/`ticketNumber`, `serie`/`series`, `fraccion`/`fraction`, `drawCode`/`drawYearCode`).
- **Seguridad e Integridad:** Ante códigos ajenos a SELAE o no reconocidos, devuelve `isValid: false` y mensaje explicativo en `errorMessage`, sin inventar números ni recurrir a valores hardcoded ficticios.

### Motor de Renderizado Híbrido (`<RealisticTicketCard />`)
- **Modo Plantilla Oficial (`draw_templates`):** Cuando existe una plantilla oficial registrada en la base de datos con `template_image_url`, superpone dinámicamente el número registrado, serie, fracción, fecha e importe según las coordenadas porcentuales de `overlay_config`.
- **Modo Vectorial Realista:** Si no se dispone de imagen externa, genera una réplica fotorrealista en SVG/CSS del boleto nacional:
  - Trama guilloche geométrica decorativa en verde lotería `#2E6146` y oro `#D97706`.
  - Capilla artística con el sello oficial **MisDecimos · SELLO DIGITAL**.
  - Tipografía matricial monoespaciada emulando la imprenta de la Fábrica Nacional de Moneda y Timbre (FNMT).
  - Código de barras GS1-128 simulado con checksum visible en la base.

---

## 5. Motor de Comprobación Oficial y Edge Function `check-prizes`

### Arquitectura Híbrida de 3 Niveles (3-Tier Hybrid Architecture)
Debido a que `loteriasyapuestas.es` bloquea peticiones server-side con código HTTP 403 (Akamai Bot Manager) y `api.elpais.com` solo cubre la edición en curso devolviendo `busqueda={"error":1}` fuera de temporada sin archivo histórico, `check-prizes` implementa una arquitectura híbrida de 3 niveles:

1. **Nivel 1 — Simulación Controlada (Entorno de Pruebas):**
   - Exclusivo para el propietario custodio del décimo (`simulatedPrizePerDecimo` / `resetSimulation`).
   - Permite verificar el comportamiento de la UI, el cálculo de cuotas y las notificaciones en cualquier momento.
   - Los avisos se registran con `check_source = 'simulacion'`: desde la v1.18.3 `record_ticket_prize_check` antepone «🧪 Simulación: » al título y «SIMULACIÓN, no es un premio real. » al texto (que también usa el push) y guarda `metadata.simulated = true`. Desde la v1.18.4 `request_prize_payout_confirmation` y `request_payout_confirmation_reminder` hacen lo mismo cuando `tickets.check_source = 'simulacion'` y formatean los importes en español (`translate(to_char(…, 'FM999G999G990D00'), ',.', '.,')`); `PrizeCheckCard` titula «Resultado simulado · Prueba». Los errores de Supabase Auth del login pasan por `translateAuthError` (`src/lib/authErrorMessages.ts`) y los fallos de cámara por `cameraStartErrorMessage` (`src/lib/scannerCamera.ts`).
2. **Nivel 2 — Motor Histórico Oficial Integrado (Navidad 2020–2025, El Niño 2020–2026):**
   - Base de datos histórica oficial (`historicalDraws.ts`, `navidadPedrea.ts`). Es un módulo puro compartido: la app lo reexporta desde `src/lib/historicalDraws.ts`, así que servidor y cliente calculan igual.
   - **Reglas de acumulación validadas con listados reales** (v1.16.0): Navidad 2025 contra el listado de RTVE y el reparto oficial de 14.000.000 € por serie; El Niño 2026 contra el listado verificado con SELAE (0 diferencias en 100.000 números). Navidad: premios mayores incompatibles entre sí; aproximaciones, centenas (1.º, 2.º, 3.º y 4.º), dos últimas cifras (1.º, 2.º, 3.º), reintegro y pedrea acumulables entre sí y con los mayores (sin cobrar la centena ni la terminación del propio premio; el Gordo sin reintegro). El Niño: los tres premios mayores no acumulan nada; el resto acumula aproximaciones, centenas, dos últimas cifras del 1.º, tres últimas del 1.º y del 2.º, extracciones de 4/3/2 cifras y reintegros.
   - **Pedrea:** los 1.794 números de cada Navidad 2020–2025. 2020–2022, 2024 y 2025 salen de las listas oficiales de SELAE (`SM_LISTAOFICIAL.A<año>.S102`) y reproducen la lista oficial sin ninguna diferencia. 2023 sale del listado de RTVE (historial de NumerosLoteriaNavidad) restando los demás premios. Si faltara la lista de algún año, el resultado llevaría `pedreaIncluded: false` y la app avisaría de que no incluye la pedrea. Las listas se guardan en `navidadPedrea.ts` en formato compacto (diferencia con el número anterior en base 36, 2 caracteres por número; `decodeNavidadPedrea()`) para que la Edge Function quepa en un despliegue pegando su código.
   - Evaluación matemática oficial (`evaluateHistoricalDraw`):
     - **Premios mayores:** El Gordo / 1.º premio, 2.º premio, 3.º premio, 4.º premios (Navidad), 5.º premios (Navidad).
     - **Aproximaciones:** Número anterior y posterior (±1) al 1.º premio (2.000 € en Navidad, 1.200 € en El Niño) y al 2.º premio (1.250 € en Navidad, 610 € en El Niño).
     - **Centenas:** Coincidencia en las tres primeras cifras con los premios mayores (100 € por décimo).
     - **Terminaciones (Últimas cifras):** Coincidencia en las 2 últimas cifras del 1.º, 2.º y 3.º premio (100 € en Navidad); extracciones de 4 cifras (350 €), 3 cifras (100 €) y 2 cifras (40 €) en El Niño.
     - **Reintegros:** Última cifra del Gordo (20 € en Navidad); 3 reintegros oficiales (20 € en El Niño).
   - Invocación atómica a `record_ticket_prize_check` con `p_check_source = 'historico_oficial'`, actualización de `status = 'VALIDADO'`, inserción en `audit_events` y despacho de Web Push a cotitulares.
3. **Nivel 3 — Sorteos en Directo y Futuros (2026+):**
   - **Sorteos Futuros (`draw_date > today` o antes de la hora peninsular oficial):** Devuelve `{ ok: false, code: 'DRAW_NOT_HELD_YET', message: 'Este sorteo se celebrará el DD/MM/AAAA. Aún no hay resultados oficiales.' }`.
   - **Sorteo en Directo y celebrados del año en curso:** Consulta a `api.elpais.com` (`NAVIDAD` y `EL_NINO`) con tiempo máximo de 10 s. La respuesta (`busqueda={...}`) se interpreta en `elpaisFeed.ts` (módulo puro con tests en Node): `error: 1` o `status: 0` → sin resultados (`DRAW_IN_PROGRESS` el día del sorteo, `RESULTS_UNAVAILABLE` otro día); `status: 1` (sorteo en curso) → `DRAW_IN_PROGRESS` sin registrar nada, indicando el importe provisional si lo hay; `status: 2–3` → resultado `provisional`; `status: 4` → `final`. `premio` son euros por décimo. Respuestas HTTP de error, JSON no válido, número distinto al pedido o tiempo agotado → `PROVIDER_UNAVAILABLE` (*«El servicio de resultados no responde…»*), sin registrar.
   - **Fuente de respaldo (`fallbackFeed.ts`, tabla `draw_results`):** si El País responde con error HTTP, JSON no válido o se agota el tiempo, o si sigue sin datos 30 minutos después del inicio del sorteo (o en días posteriores), se consulta `*CurrentStatus.json` y el listado completo de NumerosLoteriaNavidad (`api-loteria.pabloclementeperez.com/output/`, a partir de RTVE). Solo se acepta si el año de **ambos** ficheros coincide con el del sorteo (hasta que hay resultados nuevos, el listado contiene el año anterior) y el estado es ≥ 2. Los importes vienen por billete y se dividen entre 10. El listado se guarda en `draw_results` (solo `service_role`) y se reutiliza durante 3 minutos el día del sorteo, y de forma definitiva después; el resultado se registra con `check_source = 'rtve_pclemente'` y `list_status = 'provisional'`. Si El País vuelve a responder, su resultado se registra encima y `record_ticket_prize_check` solo avisa si cambia el importe. Si el respaldo indica sorteo en curso → `DRAW_IN_PROGRESS`.
   - **Sin fuentes (`SOURCES_UNAVAILABLE`):** solo cuando han fallado El País y el respaldo (pasado el margen de 30 minutos). La app muestra entonces botones para comprobar en RTVE y, en Navidad, en El Mundo con el número rellenado (`prizeCheckSources.ts`).
   - **Sorteos Pasados no Soportados:** Si el sorteo no figura en el histórico ni en el proveedor activo, devuelve `{ ok: false, code: 'HISTORICAL_UNAVAILABLE' }`.

### Estrategia de Caché y Persistencia Atómica
- **Caché en Memoria (Edge Runtime):** Map con clave `${drawDate}:${drawType}:${number}` para aislar sorteos del mismo número en diferentes años. TTL de 24 horas para resultados finales (`listStatus === 'final'`) y 5 minutos para listas provisionales. La caché solo evita repetir la consulta a El País: **cada comprobación se registra siempre** en su décimo con `record_ticket_prize_check` (varios usuarios pueden tener décimos del mismo número).
- **Refresco Forzado (`forceRefresh`):** Bypasea la caché cuando el usuario pulsa *"Comprobar de nuevo"*.
- **Varios décimos por registro (v1.20.0):** las fuentes dan el premio por décimo; la función lee `tickets.decimo_count` y registra `premio × cantidad` (`decimoCount.ts`). La caché guarda siempre el importe por décimo. `record_ticket_prize_check` usa textos en plural en los avisos cuando hay más de un décimo.
- **Importes por persona:** los avisos y el desglose `shares_breakdown` usan el reparto exacto en céntimos (partícipes e invitaciones a la baja, depositario absorbe el resto; migración `20261202130200`), igual que `src/lib/shareAmountAllocation.ts` en la app.
- **Persistencia Transaccional:** La Edge Function valida al usuario con su JWT (y lee el décimo con RLS) y registra el resultado con un cliente `service_role` llamando a `record_ticket_prize_check(..., p_checked_by = user.id)`. Los usuarios no pueden invocar esa RPC directamente, por lo que el importe del premio solo lo fija el servidor.
- **Escrituras directas protegidas en `tickets`, `ownership_shares` y `pending_invites` (migración `20261202130000`):**
  - Sin políticas `INSERT`/`DELETE` para participaciones e invitaciones ni `INSERT` para décimos: se crean, cancelan y borran solo vía RPC `SECURITY DEFINER` (el borrado del décimo sigue permitido al depositario sin partícipes y arrastra sus filas en cascada).
  - Triggers `BEFORE UPDATE` con **lista blanca de columnas** (`guard_client_ticket_update`, `guard_client_share_update`, `guard_client_invite_update`, `SECURITY INVOKER`): solo actúan si quien escribe es un rol de la API (`authenticated`/`anon`); las RPC, triggers del servidor y `service_role` pasan sin cambios. Permitido: `custom_label` y `shared_at` en participaciones e invitaciones, y `prize_paid_confirmed(_at)` solo en la participación propia. En `tickets` no se permite ninguna columna (el permiso transitorio de cambio de estado `VALIDADO` ↔ `LIQUIDADO` se retiró en la migración `20261202150100`). Cualquier columna nueva queda protegida por defecto.
  - Guardia en tests (`notificationsGuard.test.ts`): el cliente no puede volver a escribir directamente esas tablas ni cobros.
- **Política RLS `notifications_insert`:** Un usuario solo puede insertar notificaciones para sí mismo (desde `20261202150100`). Los avisos a otros usuarios los crean RPC `SECURITY DEFINER` (`notify_custody_signed`, `request_custody_signature`, comprobación de premios, invitaciones, renuncias).
- **Anexo legal validado en servidor (migración `20261202150000`):** triggers `BEFORE INSERT` `guard_client_legal_event_insert` y `guard_client_handwritten_signature_insert` (`SECURITY INVOKER`, solo para roles de la API). En `ticket_legal_events`: lista cerrada de tipos; `CUSTODY_CERTIFIED`/`HANDWRITTEN_CUSTODY_SIGNED` solo del depositario (100 % y precio del décimo); `PARTICIPATION_ACCEPTED`/`PARTICIPATION_SIGNED`/`HANDWRITTEN_PARTICIPATION_SIGNED` solo con participación `ACEPTADA` propia, con porcentaje e importe tomados de `ownership_shares`; renuncias solo sobre participación propia (porcentaje enviado limitado a 0–100). `actor_user_id`, `created_at` y `signed_at` los fija el servidor. Sin políticas `DELETE` en `ticket_certifications` ni `ticket_handwritten_signatures` (registros inmutables, como `ticket_legal_events`).
- **Permisos de ejecución:** ninguna función de `public` es ejecutable por `anon`; las funciones de trigger y auxiliares (`_audit_actor_name`, `audit_*`, `guard_*`, `handle_new_user`…) tampoco por `authenticated`.

---

## 6. Sistema de Identidad Visual y Assets PWA / Mobile

### Especificación de Marca y Composición del Isotipo
La identidad gráfica de **MisDecimos** evoluciona hacia una estética de orfebrería y numismática de alta seguridad inspirada en los billetes de lotería tradicionales y los sellos de la Fábrica Nacional de Moneda y Timbre (FNMT):
- **Contenedor Squircle Superelíptico (`n = 4.70`):** Gradiente verde esmeralda profundo (`#2E6146` a `#183E2C`) con micro-bisel superior de luz.
- **Medallón de Orfebrería Perimetral:** Doble anillo exterior dorado con guilloché de eslabones y cenefas de seguridad concéntricas.
- **Boleto Troquelado en Forma de 'D':** Cuerpo en degradado ámbar/oro (`#F59E0B` a `#C2410C`) con troquelado de perforaciones semicirculares en su margen izquierdo (matriz de billete de lotería) y dientes de engranaje en su arco derecho.
- **Rosa de los Vientos / Estrella Náutica de 4 Puntas:** Emblema central facetado en relieve tridimensional (`#FFFFFF`, `#FEF3C7`, `#F59E0B`, `#78350F`) simbolizando la buena fortuna y la guía en la custodia compartida.

### Catálogo de Recursos de Marca (`public/`)
| Archivo | Dimensiones / Formato | Propósito y Tratamiento Específico |
| :--- | :---: | :--- |
| `pwa-192x192.png` | `192x192 px` · PNG (RGBA) | Icono primario PWA, isotipo de cabecera en `AppShell.tsx`, emblema en `LoginPage.tsx` e icono de notificación Web Push en Android. Incluye esquinas transparentes antialiased. |
| `pwa-512x512.png` | `512x512 px` · PNG (RGBA) | Icono de alta definición para el manifiesto PWA, splash screen y lanzadores de escritorio. |
| `apple-touch-icon.png` | `180x180 px` · PNG (RGB) | Icono específico para iOS Safari / iPadOS. Fondo verde esmeralda sólido (`#22573F`) en las 4 esquinas para evitar que el renderizador de SpringBoard rellene transparencias con negro. |
| `favicon.ico` | Multi-tamaño (`16`, `32`, `48`, `64 px`) · ICO | Favicon clásico para pestañas y marcadores en navegadores de escritorio (Windows, macOS, Linux) con realce de contraste. |
| `favicon.svg` | Vectorial escalable · SVG | Favicon moderno para navegadores compatibles con visualización nítida a cualquier factor de escala y densidad Retina. |
| `masked-icon.svg` | Vectorial monocromo · SVG | Máscara de un solo canal en negro (#000000) requerida por Safari para Pinned Tabs en macOS. |
| `badge-mono.png` | `192x192 px` · PNG (Alpha) | Plantilla monocroma de silueta para la barra de estado de notificaciones en Android 5+. |

---

## 7. Certificación Legal, Relay AutoFirma y Generación de PDF

- **Carga bajo demanda:** `TicketDetailPage` importa `LegalCertificationTab` con `React.lazy` + `Suspense`, de modo que `pdf-lib`, `node-forge`, `CertificateSignModal` y `legalPdfGenerator` forman un chunk aparte (`LegalCertificationTab-*.js`) que solo se descarga al abrir la pestaña *Certificación*; Workbox lo precachea igualmente para uso sin conexión.

- **Pestaña Certificación (v1.19.0):** `LegalCertificationTab` pinta dos tarjetas: *Foto del décimo* (estado compartido `photoFile`/`sharedPhotoSha256`/`existingPhotoPath`) y *Certificar*. Las opciones de firma las decide la función pura `evaluateCertifyActions` (`src/lib/certificationTexts.ts`, con tests) a partir de la foto, quién ha firmado y con qué método; el mismo módulo genera las declaraciones (`buildOwnerDeclaration`, `buildParticipantDeclaration`) que usan el modal de certificado, `HandwrittenSignatureTab` (ahora con prop `showForm`, sin aviso propio) y `generateLegalCustodyPdf`. No hay cambios en la base de datos ni en las Edge Functions.

### Edge Function `autofirma-relay` (`supabase/functions/autofirma-relay/index.ts`)
- **Despliegue sin JWT (`--no-verify-jwt`):** Necesario porque el cliente nativo Java/Android de AutoFirma (`UrlHttpManagerImpl`) envía el resultado directamente sin cabecera `Authorization: Bearer`. Incluye cabeceras CORS `Access-Control-Allow-Origin: *`.
- **Protocolo `@firma` (`stservlet`):**
  - **`op=put` (`POST`):** Extrae `op`, `id` (`^[A-Za-z0-9]{1,64}$`, generado por el cliente con longitud `<= 20` caracteres y sin parámetro `key` para evitar cifrado simétrico) y `dat` combinando query params y cuerpo (`application/x-www-form-urlencoded`, JSON o multipart), rechazando `dat` de más de 64 KB (`413 ERR_TOO_LARGE`), almacenándolos temporalmente en `public.autofirma_sessions` y respondiendo `200 OK` (`OK`).
  - **`op=get` (`GET`/`POST`):** Purga sesiones caducadas con TTL de **10 minutos** (reforzado por el trigger `trg_cleanup_expired_autofirma_sessions`), entrega el payload `dat` de lectura única y elimina inmediatamente el registro de la sesión (o devuelve `NO_DATA` si aún no ha llegado).
- **Compatibilidad Multiplataforma:** Soporta escritorio y móvil (Android/iOS), normalizando segmentos `<cert>|<cms>` en Base64URL/Base64 y decodificando cadenas de certificados ASN.1/DER concatenadas de `KeyChain` en Android en modo no estricto (`forge.asn1.fromDer(bytes, false)`).

### Edge Function `verify-signature` (`supabase/functions/verify-signature/`, v1.18.2)
- **Única vía para guardar firmas con certificado digital** (`CUSTODY_CERTIFIED`, `PARTICIPATION_SIGNED`, `PARTICIPATION_RENOUNCED` firmada). Requiere JWT de usuario (`verify_jwt: true`); la app la llama con `submitVerifiedSignature` (`src/services/digitalSignatureService.ts`) enviando `canonical_payload`, `signature_b64` (CMS separado), `certificates_b64` (cadena del `.p12` o la que devuelve AutoFirma, máx. 6), `cert_method` y, para la custodia, `photo_path`/`photo_sha256`.
- **Relación con el décimo:** custodia solo por el depositario, una vez por décimo y con la foto ya subida a `ticket-certifications/<uid>/<ticket>/`; firma y renuncia solo sobre una participación propia `ACEPTADA` de ese décimo.
- **Documento firmado (`payloadChecks.ts`):** el payload canónico debe coincidir con el décimo (número, sorteo, fecha, serie, fracción, precio), el usuario, el acto, la cuota y la huella de la foto, con una antigüedad máxima de 2 h (5 min de desfase de reloj).
- **Firma y certificado (`verifyCms.ts`, `pkijs`/`asn1js` vía `deno.json`):** verifica `messageDigest` y la firma del `SignerInfo`, rechaza certificados de CA, caducados o aún no válidos, y valida la cadena con `CertificateChainValidationEngine` contra las raíces de `trustedRoots.ts` (AC RAIZ FNMT-RCM, ACCVRAIZ1, Izenpe.com, Firmaprofesional; copiadas del almacén Mozilla). Los intermedios que falten se descargan de la URL `caIssuers` del certificado solo desde `fnmt.es`, `fnmt.gob.es`, `accv.es`, `izenpe.com`, `izenpe.eus` y `firmaprofesional.com` (5 s, 64 KB). **Añadir una autoridad** (p. ej. DNIe «AC RAIZ DNIE 2»): pegar su PEM y huella en `trustedRoots.ts`, su dominio en `ALLOWED_ISSUER_HOSTS` y volver a desplegar.
- **Formato de AutoFirma en Android (v1.21.0):** `base64ToBytes` admite escapes de URL (`%2B`, `%2F`, `%3D`), base64 URL-safe, saltos de línea y varios bloques concatenados con su relleno; un certificado adjunto ilegible se ignora (`decodeExtraCertificates`) en lugar de hacer fallar la verificación. La app ya envía base64 estándar recodificado desde los bytes leídos (`decodeAutoFirmaSegment` en `digitalSignature.ts`).
- **Documento firmado por AutoFirma Android (v1.21.1):** `candidatePayloadEncodings` prueba, en orden, el UTF-8 del payload y codificaciones deterministas del mismo texto (base64, base64url con y sin relleno, base64url decodificado con un decodificador estándar, Latin-1, CRLF); la verificación del `SignerInfo` es la misma para todas y `payloadChecks.ts` sigue comprobando el texto canónico. Si la firma es implícita, `octetStringContent` extrae el contenido embebido (también BER troceado), exige que sea uno de esos candidatos y se elimina antes de verificar: pkijs priorizaría el contenido embebido sobre el documento enviado. Si nada coincide, `logDigestDiagnostics` escribe en los logs `verify-signature digest:` con el algoritmo, el `messageDigest` firmado y el hash de cada candidato (sin datos personales).
- **Registro con `service_role`:** nombre, NIF, emisor y número de serie salen del certificado (no del cliente); guarda `ticket_certifications` (con código `MD-AAAA-XXXX-XXXX`) y el evento en `ticket_legal_events` con `metadata.verified_by_server`, la cadena, la fecha de caducidad del certificado y la hora de firma CMS. Errores: `{ ok: false, code, error }` (`PAYLOAD_MISMATCH`, `BAD_SIGNATURE`, `CERT_EXPIRED`, `UNTRUSTED_ISSUER`…), mostrados tal cual en la app.
- **Tiempo real (v1.21.2, migración `20261204000000_realtime_signatures`):** las tres tablas de firmas están en la publicación `supabase_realtime`; `TicketDetailPage` escucha `postgres_changes` filtrado por `ticket_id` y recarga el detalle, de modo que una firma hecha en otro dispositivo aparece sin recargar. Realtime aplica la RLS de `SELECT` de cada tabla.
- **Base de datos (migración `20261203180000_digital_signatures_server_only`):** sin política `INSERT` de clientes en `ticket_certifications` y `guard_client_certification_limits`/`guard_client_legal_event_limits` rechazan (42501) desde `authenticated`/`anon` certificaciones y eventos con firma o datos de certificado. La app sigue insertando la aceptación, la renuncia sin certificado y las firmas manuscritas.

### Procesamiento Criptográfico y Generación PDF en Cliente
- **`src/lib/digitalSignature.ts` (`node-forge` + Web Crypto API):**
  - Procesa archivos `.p12 / .pfx` en memoria (extracción de clave privada y certificado X.509, validación de vigencia, extracción de `fullName`, `nif`, `issuer`, `serialNumber` y firma PKCS#7/CMS SHA-256) y decodifica respuestas CMS/X.509 de AutoFirma.
  - Calcula huellas criptográficas `SHA-256` mediante `globalThis.crypto.subtle.digest('SHA-256', ...)` tanto para la fotografía del anverso como para el payload canónico determinista (`buildCanonicalLegalPayload` en `src/lib/legalCustody.ts`).
- **`src/lib/legalPdfGenerator.ts` (`pdf-lib`):**
  - Genera el Documento Legal PDF A4 unificado con fuentes estándar WinAnsi (sanitización ASCII sin caracteres `?`), contención proporcional de la fotografía del anverso (`scaleToFit`), tabla unificada de participaciones (`ACTIVA`, `SIN RECLAMAR`, `RENUNCIADA`) con prioridad de identidad del Certificado Digital, y Anexo Cronológico Inmutable paginado automáticamente con las imágenes PNG de las firmas manuscritas incrustadas inline (`embedPng`).



## Programa de testers: página `/testers` y Edge Function `tester-signup` (v1.25.0)

- `App.tsx` sirve `TesterSignupPage` antes de exigir sesión cuando `isTesterPagePath` (`src/lib/testerSignup.ts`) reconoce `/testers`, `/tester` o `/probar`. Los enlaces de Google Play se construyen con el paquete `es.misdecimos.app` (comprobado contra `android/twa-manifest.json` en `testerSignup.test.ts`). Las capturas están en `public/testers/` (las de la app con datos de ejemplo, sin datos reales).
- El formulario valida con `validateTesterSignup` y llama a la Edge Function **`tester-signup`** (`verify_jwt: false`, pública). La función: solo `POST`; CORS limitado a los dominios de la app, previews de Vercel y localhost; campo trampa `website`; repite la validación; máximo 5 altas por hora por IP (la IP se guarda como SHA-256 con sal, nunca en claro); un correo repetido vuelve a avisar hasta un máximo de 3 avisos (RPC `bump_tester_signup`, atómica y solo `service_role`, que incrementa `attempts`; desde la v1.25.2) y después responde 409; guarda en `public.tester_signups` y envía el aviso con la API de Resend a `TESTER_SIGNUP_TO` con `reply_to` el correo del tester. **Nunca envía correo a la dirección introducida** (no sirve para mandar spam a terceros). Desde la v1.25.1 el aviso incluye el mensaje para el tester (`buildTesterReadyMessage`) en un recuadro copiable y un botón `mailto:` «Responder con este mensaje».
- Tabla `public.tester_signups` (`id`, `email`, `name`, `ip_hash`, `user_agent`, `created_at`, `attempts`, `last_attempt_at`; índice único por `lower(email)`): RLS activado sin políticas y sin privilegios para `anon`/`authenticated`; solo la usa `service_role`. Migraciones `20261204160000_tester_signups` y `20261204170000_tester_signup_attempts`.
- Secretos de la función (en producción y en staging): `RESEND_API_KEY` (clave de solo envío limitada al dominio), `TESTER_SIGNUP_TO`, y opcionales `TESTER_SIGNUP_FROM` y `TESTER_IP_SALT`.

## Cuenta, ayuda, firmados y pista de deslizar (v1.34.0)

- `ProfilePage`: nueva sección `'cuenta'` (métodos de acceso de `describeSignInMethods` y eliminación de cuenta, que sale de la parte inferior). Scroll: `openSection` guarda `scrollY` en una ref y `closeSection` lo restaura; Historial y Ayuda lo guardan en `sessionStorage` (`profileScrollMemory.ts`, clave `misdecimos_profile_scroll`) y el perfil lo recupera al montarse. `HelpPage` vuelve a `PROFILE_PATH` (`/perfil`) con sesión; textos en `supportMessage.ts` (`HELP_INTRO_TEXT`, `HELP_FAQ`).
- `TicketsPage`: «Firmados» con `buildSignedSummary` (`listSummaries.ts`) sobre los `ticket_legal_events` del usuario con `PARTICIPATION_SIGNED_EVENT_TYPES` (la RLS ya permite leerlos a los participantes). Pista de deslizar: `swipeHint.ts` (`localStorage` `misdecimos_swipe_hint_seen`, `shouldShowSwipeHint`, `buildSwipeHintSteps`); se espera a que no haya ningún `[role="dialog"]` y `SwipeableTicketCard` recibe `playSwipeHint` en la primera tarjeta (cancelable con `pointerdown`; sin movimiento si `prefers-reduced-motion`).
- `SwipeableTicketCard`: las capas de acción miden `SWIPE_ACTION_WIDTH + 22 px` y llevan el color de fondo, de modo que las esquinas redondeadas de la tarjeta no dejan huecos. `InviteClaimModal`: `inputMode="numeric"`. Sin cambios de base de datos.

## Perfil unificado, bloqueo por separado y casita (v1.33.0)

- `ProfilePage`: estado `activeSection` (`'datos' | 'notificaciones' | 'seguridad' | 'archivados'`) y menú `menuRows`; cada subpantalla reutiliza el bloque que antes era una tarjeta. `useModalBackHandler` con `modalKey: 'profile-section'` hace que Atrás vuelva al menú. «Historial de movimientos» navega a `/auditoria` y «Ayuda y contacto» a `/ayuda`.
- Bloqueo: `SecurityLockSetupModal` pasa a los modos `enableBiometric`, `disableBiometric`, `enablePin`, `changePin` y `disablePin`. La huella se registra sin código y el código se guarda sin huella; `planLockFactorRemoval` (`src/lib/securityLockOptions.ts`) decide qué borrar al quitar uno (si no queda ninguno, `clearAllBiometricSecurityState`). Quitar la huella con código deja `credentialId` vacío y el bloqueo activo. `BiometricLockScreen` sustituye «Cerrar sesión (he olvidado el código)» por `EMAIL_RECOVERY_LABEL` («Entrar con mi correo»). Los usuarios que ya tenían huella y código no cambian.
- `AppShell`: `showHomeButton` (fuera de la pestaña `billetes` o con un décimo abierto) muestra la casita (`House`) antes de compartir y la campana; reutiliza `goHome`, igual que pulsar «Mis Décimos».
- Tipografía: `font-mono` se sustituye por `tabular-nums` (letra de la app con cifras de ancho fijo) salvo en el diagnóstico de `VersionBadge`, huellas `SHA-256` y detalles técnicos de auditoría. Sin cambios de base de datos.

## Lista principal: Décimos · Participaciones · Premiados (v1.32.0)

- `HomeTicketFilter` pasa a `'decimos' | 'participaciones' | 'premiados'` y `filterHomeTickets(items, filtro)` separa por `isOwner` (ya no recibe el predicado de «compartido»). `normalizeHomeFilter` convierte los valores antiguos (`todos`, `compartidos`, `sin_premio`) guardados o en la URL en `decimos`; `?tab=participaciones` (al aceptar una invitación) abre Participaciones.
- Resúmenes en `TicketsPage`: Décimos → `buildPrizesSummary` sobre los décimos propios y «Compartidos: X de Y» con `isSharedListItem`; Participaciones → `buildPrizesSummary` sobre los ajenos y `buildDrawsSummary`; Premiados → `PrizesHeroCard` sin cambios. `buildSharedSummary` queda sin uso en la pantalla.
- `TicketListItemCard` recibe `sharedWithCount` (participaciones `ACEPTADA` de otras personas en un décimo propio) y muestra «Compartido con N» bajo el sorteo. Sin cambios de base de datos.

## Activar notificaciones desde Notificaciones (v1.31.0)

- `resolvePushBannerState` (`src/lib/pushBanner.ts`) decide el recuadro de `AlertsPage`: `activate` si hay soporte Web Push y el permiso no es `granted` o `profile.push_enabled` es falso; `blocked` si el permiso es `denied`; `hidden` en otro caso. «Activar» usa `subscribeUserToPush` (mismo flujo que Perfil), `resetPushPromptDismissals` y `refreshProfile`. El permiso se vuelve a leer en `visibilitychange` (al volver de los ajustes). Sin cambios de base de datos.

## Pantalla de entrada e icono de Android (v1.30.0)

- `LoginPage` sin tarjeta: métodos de acceso apilados (Google primero; «Código por correo» despliega el formulario con `isEmailFormOpen`, abierto de inicio si `shouldShowGoogleSignIn` es falso) y la casilla de Términos una sola vez, fuera de los métodos. El paso `otp` no cambia.
- Icono adaptable de Android: `ic_maskable` (todas las densidades) y `public/pwa-maskable-512x512.png` pasan a tener fondo continuo a sangre (degradado gris oscuro) con el balón en la zona segura; antes llevaban un cuadrado redondeado interior que no encajaba con la máscara del lanzador. La capa de fondo de `mipmap-anydpi-v26/ic_launcher.xml` es negra en lugar de blanca. `versionCode` 2 / `versionName` 1.0.1 en `android/app/build.gradle` y `twa-manifest.json` para subir el nuevo AAB.

## Invitaciones y reparto (v1.29.0)

- Migración `20261205170000_invite_preview_ticket_price`: `accept_pending_invite` con `p_confirm = false` añade `ticket_price` y `decimo_count` al JSON de la vista previa; la aceptación, validaciones y permisos no cambian (rollback con la definición anterior en el propio archivo).
- `computeInviteAmounts` (`src/lib/inviteAmount.ts`) calcula el importe de la participación y el total del décimo; sin `ticket_price` usa 20 € × `decimo_count`. `InviteClaimModal` lo usa y deja solo «Rechazar» (confirmación en dos pulsaciones) y «Aceptar».
- `buildWhatsAppShareMessage` ya no incluye el código de 6 dígitos (`shortCode` opcional); `equalSplitPreview` devuelve `participationLines` (una línea por participación); `OwnershipBreakdownCard` muestra «Repartir mi X %» con `formatSharePercent`.

## Lista principal: pestañas y tarjetas resumen (v1.28.0)

- `HomeTicketFilter` = `'todos' | 'compartidos' | 'premiados'` (`ticketCardHelper.ts`). `filterHomeTickets(items, filtro, isShared)` recibe el predicado de «compartido», que `TicketsPage` construye con `isSharedListItem` (`src/lib/listSummaries.ts`): participación recibida, o décimo propio con participaciones `ACEPTADA`/`PENDIENTE` de otros o invitaciones `PENDIENTE`. Un filtro guardado o en la URL con el valor antiguo `sin_premio` vuelve a `todos`.
- `listSummaries.ts` (funciones puras, con tests): `buildDrawsSummary` (sorteados = comprobados o con fecha anterior a hoy en hora de Madrid), `buildSharedSummary` (personas distintas con participación aceptada y décimos aceptados por todos) y `percentOf`. El importe jugado sigue saliendo de `buildPrizesSummary`, ahora con los porcentajes de invitaciones pendientes para que el reparto cuadre al céntimo.
- `<ListSummaryCard />` es la tarjeta común (etiqueta + píldora + barra) con tonos `gold`, `green` y `emerald`; `<PrizesHeroCard />` la usa para Premiados.
- `SwipeableTicketCard` solo monta las capas de acción cuando el desplazamiento supera `SWIPE_REVEAL_THRESHOLD_PX` (4 px); la tarjeta (`resolveTicketCardPresentation`) ya no lleva filos `border-l`/`border-r` de colores.

## Nota privada del propietario en participaciones (v1.42.0)
- Tabla `share_owner_notes (ticket_id, owner_id, target_type 'share'|'invite', target_id, note ≤ 80, UNIQUE(target_type, target_id))` con RLS: solo el propietario del décimo (`owner_id = auth.uid()` y `tickets.owner_id = auth.uid()`), y en `INSERT`/`UPDATE` el destino debe pertenecer a ese décimo. `custom_label` de `ownership_shares`/`pending_invites` queda vacío y sin uso.
- `TicketDetailPage` carga las notas solo si es propietario y aplica `applyOwnerNotes` únicamente a los datos de `OwnershipBreakdownCard`; `LegalCertificationTab` (Acuerdo y PDF) usa los datos originales. `getShareDisplayName`: perfil → nota → `label` → «Participación N».
- Trigger `profiles_purge_share_owner_notes` (`AFTER UPDATE OF deleted_at`, retorno inmediato salvo al pasar de NULL a fecha) borra las notas de una cuenta eliminada.

## Notas en las tarjetas y reaceptación de Términos (v1.41.0)
- `TicketsPage.loadTickets` añade al `Promise.all` una consulta `ticket_user_notes (ticket_id, notes)` filtrada por `user_id` (RLS ya limita a las notas propias); el mapa `noteByTicketId` se guarda también en la caché *stale-while-revalidate*. `resolveCardNotePreview` (`ticketCardHelper.ts`) colapsa espacios y saltos; `TicketListItemCard` recibe `notePreview` y lo pinta con `truncate`.
- `TermsReacceptanceGate` (montado en `App.tsx` tras `AppShell`) usa `needsTermsReacceptance(profile, versiónLocal)`: sin perfil no bloquea; con `terms_version` distinta de `CURRENT_TERMS_VERSION` (y sin aceptación local de la vigente) muestra un modal sin cierre (`z-[45]`, por debajo de `BiometricLockScreen` `z-50`). Aceptar hace `update` de `profiles.terms_accepted_at/terms_version` (columnas en la lista blanca de `guard_client_profiles`), guarda la versión local y llama a `refreshProfile`.
- Textos legales `2026-12-v3`: `TERMS_AND_CONDITIONS_SECTIONS` (8) y `PRIVACY_POLICY_SECTIONS` (9) copiados literalmente de los documentos del propietario.

## Eliminación de cuenta automática (v1.40.0)

- Migración `20261209150000_self_service_account_deletion`. RPC para la app (solo `authenticated`): `request_account_deletion()` → `{status: 'deleted', deleted_ticket_ids, kept_tickets}` o `{status: 'scheduled', requested_at, blocking_tickets[]}`; `get_account_deletion_status()`; `cancel_account_deletion()`. Internas (sin `EXECUTE` para `anon`/`authenticated`): `_account_deletion_blocking_tickets(uuid)`, `_account_deletion_blocking_json(uuid)`, `_execute_account_deletion(uuid)`, `process_account_deletions()`.
- `process_account_deletions()` se ejecuta con **pg_cron** (`process-account-deletions`, `23 3 * * *`): completa las solicitudes aplazadas sin bloqueos y purga los registros de `account_deletion_archive` con `purge_after` vencido. Para borrar eventos legales activa `app.account_purge` (`set_config` local), que `prevent_ticket_legal_events_mutation` acepta como única excepción a la inmutabilidad.
- `_execute_account_deletion` modifica `auth.users` (correo `eliminada-<id>@cuenta-eliminada.invalid`, `banned_until = 'infinity'`, sin contraseña ni metadatos) y borra `auth.identities`, `auth.mfa_factors`, `auth.refresh_tokens` y `auth.sessions`; no borra la fila de Auth porque participaciones, firmas y eventos legales la referencian. El perfil no se borra (la auditoría depende de él en cascada).
- Cliente: `AccountDeletionCard` (`src/components/profile/`) y `accountDeletion.ts`. Antes de pedirla borra `avatars/<uid>/avatar.webp`; tras una eliminación inmediata borra las fotos de `ticket-certifications/<uid>/<ticket>/` de los décimos eliminados (la API de Storage no permite borrar desde SQL). Avisos nuevos: `ACCOUNT_DELETION_REQUESTED`, `ACCOUNT_DELETION_CANCELLED`, `ACCOUNT_DELETED`; auditoría `ACCOUNT_DELETED`.

## Importes iguales para todos (v1.39.2)

- `computeDisplayShares(totalCents, slices)` (`shareAmountAllocation.ts`) da a cada parte el % visible (`visibleOwnerPercent` para el propietario) y el importe `floor(total × %)`; el resto (céntimos y centésimas) queda en `remainderCents`/`remainderPercent`, a cargo del propietario. Lo usan `OwnershipBreakdownCard` (detalle), `CreateParticipationSheet` (vista previa con importe) y `LegalCertificationTab` para el PDF, que con `formatRemainderNote` añade una nota bajo la tabla de partícipes (`amountsNote` en `legalPdfGenerator`, que redondea a la baja con `floorEuros`). El payload firmado de la renuncia no cambia.

## Acuerdo en lugar de Certificación (v1.27.0)

- Solo cambian textos visibles: `certificationTexts.ts` (`CERTIFY_SECTION_TITLE` = «Firma de acuerdo», sin `HANDWRITTEN_LEGAL_HINT`), `legalAuditHelper`/`auditHelper`/`legalPdfGenerator` (títulos de eventos y PDF, con `PDF_DISCLAIMER_LINES` al pie de cada página), `resolveTicketSealState` (modo `digital`/`handwritten`/`unsigned`; `TicketListItemCard` no pinta icono si no hay firma). Los identificadores internos (`certificacion`, `?tab=certification`, tablas y tipos de evento) no cambian para no romper enlaces ni datos.
- `BarcodeScannerModal` ya no captura fotograma y `TicketFormModal` ya no sube `anverso-scan-*`; `LegalCertificationTab` sigue precargando los que ya existen.
- Migración `20261205100000_agreement_notification_texts`: nuevos textos de `notify_custody_signed` y `request_custody_signature` (rollback con las definiciones anteriores).
- `CURRENT_TERMS_VERSION = '2026-12-v1'` (desde v1.39.2, `'2026-12-v2'`: 8 apartados con párrafos separados por `\n\n`, pintados con `whitespace-pre-line`; fecha propia `TERMS_LAST_UPDATED`) y `USAGE_DISCLAIMER` en `termsAndConditions.ts`.

## Ayuda y sugerencias: pantalla `/ayuda` y Edge Function `support-message` (v1.26.0)

- `App.tsx` sirve `HelpPage` cuando `isHelpPagePath` (`src/lib/supportMessage.ts`) reconoce `/ayuda`, `/soporte` o `/contacto`, antes del login pero después de cargar la sesión: las preguntas frecuentes (`HELP_FAQ`) y el contacto son públicos; el formulario solo aparece con sesión. Perfil enlaza la pantalla con «Ayuda, dudas y sugerencias».
- El formulario valida con `validateSupportMessage` (categoría de una lista cerrada, asunto 3-100 caracteres en una línea, mensaje 10-2000 con saltos de línea, saneado con `sanitizeText`) y llama a **`support-message`** con `invokeEdgeFunction` (JWT del usuario).
- La función (`verify_jwt: true`): solo `POST`; CORS limitado como `tester-signup`; obtiene el usuario con `auth.getUser(token)` y nunca acepta identidad ni correo del cuerpo; campo trampa `website`; repite validación y saneado (el asunto sin saltos de línea evita inyección de cabeceras); máximo **3 mensajes por hora y 10 por día** por usuario (429); inserta con el cliente parametrizado de supabase-js en `public.support_messages`; envía con Resend a `SUPPORT_TO` (por defecto `soporte@misdecimos.es`, reenviado por Cloudflare Email Routing) con `reply_to` el correo de la cuenta y todo el contenido escapado con `escapeHtml`. No envía nada al usuario.
- Tabla `public.support_messages` (`id`, `user_id` → `auth.users` `ON DELETE CASCADE`, `category`, `subject`, `message`, `app_version`, `user_agent`, `created_at`, con `CHECK` de longitudes y categorías): RLS activado sin políticas y sin privilegios para `anon`/`authenticated`. Migración `20261204180000_support_messages`.

## Eliminación de cuenta por solicitud (v1.24.0)

- `/eliminar-cuenta` es una página legal pública más (`getLegalPageFromPath` → `LegalPage`), servida antes de exigir sesión. Su contenido (`ACCOUNT_DELETION_SECTIONS`) y el enlace `buildAccountDeletionMailto` están en `src/lib/legalPages.ts`.
- La eliminación se hace manualmente desde Supabase al recibir la solicitud; no hay RPC de autoborrado. `privacidad@misdecimos.es` se recibe con Cloudflare Email Routing (reenvío al propietario).

## Acceso con contraseña para revisores (v1.23.0)

- Visibilidad (v1.30.0): `shouldShowPasswordLogin` (`src/lib/passwordLogin.ts`) muestra el enlace solo si `document.referrer` empieza por `android-app://` (TWA), si la app está en modo *standalone* en Android o con `?acceso=revisor`.
- `LoginPage` (paso `password`) → `supabase.auth.signInWithPassword`. Validación pura en `src/lib/passwordLogin.ts` (correo normalizado, contraseña sin recortar, Términos aceptados) y error `invalid_credentials` traducido en `authErrorMessages.ts`.
- El proveedor «Email» de Supabase Auth ya admite contraseña; solo la tienen las cuentas creadas en *Authentication → Users → Add user* (con *Auto Confirm*). Sin cambios en la base de datos: `handle_new_user` crea el perfil igual que con el código por correo.

## Acceso con Google (v1.17.0)

- **Enlace del correo (v1.30.1):** las plantillas «Magic Link» y «Confirm signup» de Supabase apuntan a `{{ .SiteURL }}/entrar?token_hash={{ .TokenHash }}&type=email`. Al cargar, `AuthContext` detecta el enlace (`parseEmailLinkParams`, `src/lib/emailLinkAuth.ts`), limpia la URL (`/entrar` → `/`), llama a `supabase.auth.verifyOtp({ token_hash, type })` y no muestra la pantalla de entrada hasta terminar; si falla, guarda el aviso en `sessionStorage` (`misdecimos_login_error`) y `LoginPage` lo muestra. Como el enlace es de nuestro dominio, Android lo abre directamente en la app (App Links) y la sesión queda en la app. Para el enlace antiguo (sesión en `#access_token=…`), un `hashchange` recoge la sesión con `setSession` cuando la app ya estaba abierta y solo cambia el fragmento. `parseOAuthReturnError` trata `otp_expired` antes que `access_denied`.
- **Flujo:** `LoginPage` → `supabase.auth.signInWithOAuth({ provider: 'google' })` con `redirectTo` = misma ruta (`buildOAuthRedirectTo` en `src/lib/oauthHelper.ts`). Se mantiene el **flujo implícito** del cliente (`detectSessionInUrl: true`): con PKCE, el enlace del correo dejaría de funcionar si se abre en otro navegador (habitual con el navegador interno de Gmail).
- **Usuarios nuevos:** el trigger `handle_new_user` crea el perfil con `full_name`/`name` y `avatar_url` de los metadatos de Google; no requiere cambios en la base de datos. Supabase vincula automáticamente la identidad de Google a una cuenta existente con el mismo correo verificado. El bloqueo con huella/código es local y no depende del método de acceso.
- **Errores de vuelta:** `parseOAuthReturnError` traduce `error`/`error_description` (query o fragmento) y `stripOAuthErrorParams` limpia la URL.
- **iOS instalado:** `shouldShowGoogleSignIn` oculta el botón en modo *standalone* de iPhone/iPad.
- **Páginas legales:** `App.tsx` muestra `LegalPage` para `/privacidad` y `/terminos` antes de comprobar la sesión (`getLegalPageFromPath`).
- **Configuración externa:** cliente OAuth web en Google Cloud (redirect URI `https://xmdghpyfrblmtjtevtru.supabase.co/auth/v1/callback`) y proveedor Google activo en Supabase Auth.

---

## Entornos: producción y pre-producción (v1.21.4)

- **Producción:** Supabase `xmdghpyfrblmtjtevtru`, web `https://www.misdecimos.es` (rama `main`).
- **Pre-producción (staging):** Supabase `lpwhggayqccsmszijmqj`, web `https://dev.misdecimos.es` (rama `develop`, dominio asignado en Vercel) y todas las previews. Las variables `VITE_SUPABASE_*` de *Preview* en Vercel apuntan a staging.
- **Paridad:** las mismas migraciones (registradas con el mismo nombre) y las mismas Edge Functions en ambos proyectos. El código no depende del proyecto:
  - Cliente: `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`; los enlaces de invitación usan `window.location.origin`.
  - Base de datos: `public.app_project_url()` y `public.app_anon_key()` (`SECURITY DEFINER`) leen los secretos de Vault `app_project_url` y `app_anon_key`, con los valores de producción por defecto. Las usan `trigger_send_push_notification` (URL de `send-push`) y `guard_client_profile_write` (prefijo de los avatares). `app_anon_key()` solo la ejecuta `service_role`.
  - Edge Functions: usan las variables `SUPABASE_*` que inyecta cada proyecto; `send-push` necesita además sus secretos VAPID en cada proyecto.
  - CSP (`vercel.json`): `connect-src` e `img-src` admiten los dos proyectos.
- **Flujo futuro (cuando se active):** probar en previews / `dev.misdecimos.es` contra staging aplicando allí primero las migraciones; al publicar en `main`, aplicar las mismas migraciones en producción. Hoy el flujo sigue siendo el de `AGENTS.md` (migraciones directamente en producción); toda migración nueva se aplica también en staging para mantener la paridad.

## App Android: Trusted Web Activity (v1.22.0)

- `android/` contiene el proyecto Gradle generado por Bubblewrap (`@bubblewrap/core`) a partir de `android/twa-manifest.json`: paquete `es.misdecimos.app`, `launchUrl` `https://www.misdecimos.es/`, orientación vertical, colores e iconos de la PWA y `enableNotifications: true`.
- La app no contiene la web: `LauncherActivity` (androidbrowserhelper) abre el sitio en Chrome como TWA. Comparte el service worker, la caché, el push VAPID y la sesión de Supabase con la PWA; las actualizaciones siguen el mecanismo de `useAutoAppUpdate`.
- **Notificaciones:** con la delegación activa, Chrome entrega los avisos push a la app Android (icono `ic_notification_icon`, generado desde `badge-mono.png`), que pide el permiso de notificaciones en Android 13+.
- **Verificación del dominio:** `public/.well-known/assetlinks.json` (servido como `application/json` y sin caché, `max-age=0`, por `vercel.json`; los archivos estáticos tienen prioridad sobre el rewrite de la SPA) autoriza el paquete con la huella SHA-256 del certificado. Si falta o no coincide, Chrome abre la app como Custom Tab con barra de direcciones.
- **Google Play:** con la firma de aplicaciones de Play, Google firma lo que instalan los usuarios con su clave; nuestro keystore es la clave de subida. `assetlinks.json` lista la huella de nuestra clave (APK manual) y las de firma de Google (Play Console → Protegida con Play → Firma de aplicaciones). Si Google rota su clave, hay que añadir la nueva huella.
- **Firma:** keystore RSA 2048 (alias `misdecimos`) fuera del repositorio (`android/.gitignore`). Cambiar de clave obliga a añadir la nueva huella a `assetlinks.json` y a desinstalar la app anterior.
- **Tests:** `androidTwa.test.ts` comprueba que el TWA apunta a `APP_PUBLIC_ORIGIN`, que `assetlinks.json` autoriza el mismo paquete con una huella válida y que las claves están ignoradas en Git.
