# 🎟️ MisDecimos

**MisDecimos** es una plataforma Web PWA (Progressive Web App) diseñada para la gestión segura, custodia compartida, certificación legal y reparto transparente de participaciones de décimos de Lotería Nacional (sorteos extraordinarios oficiales de **Lotería de Navidad** y **El Niño**) entre amigos, familiares y peñas. Incluye **certificación legal de custodia** mediante Certificado Digital (**AutoFirma** / `.p12` / `.pfx`), **Firma Manuscrita** y generación de **Documento Legal PDF** unificado.

---

## 🗺️ Índice Rápido de Navegación

### 📚 Documentación y Decisiones del Proyecto

| Documento | Descripción |
| :--- | :--- |
| [Guía de Pantallas y Flujos de Usuario](./docs/SCREENS_GUIDE.md) | Qué hace cada vista, modal y botón de la aplicación. |
| [Reglas de Negocio y Decisiones Funcionales](./docs/BUSINESS_RULES.md) | Fórmulas de reparto, estados del décimo, renuncias y liquidación. |
| [Arquitectura Técnica y Base de Datos](./docs/ARCHITECTURE.md) | Esquema ER de las tablas, catálogo de RPCs, GS1-128 y Edge Functions. |
| [Estado del Proyecto y Roadmap](./docs/STATUS.md) | Fases completadas, versión activa y trazabilidad de releases. |
| [Reglas de Agentes y Git Flow](./AGENTS.md) | Normas de ingeniería, flujo Git estricto, base de datos y seguridad. |
| [Historial de Versiones (Changelog)](./CHANGELOG.md) | Últimas versiones; el historial completo está archivado en [docs/changelog/](./docs/changelog/). |

### 🖥️ Acceso Directo al Código por Pantalla / Módulo

| Módulo / Pantalla | Componente / Archivo Fuente | Descripción |
| :--- | :--- | :--- |
| **Login y OTP** | [`src/pages/LoginPage.tsx`](./src/pages/LoginPage.tsx) · [`src/context/AuthContext.tsx`](./src/context/AuthContext.tsx) · [`src/lib/oauthHelper.ts`](./src/lib/oauthHelper.ts) | Autenticación OTP por email (reintento `email`/`signup`), **Continuar con Google** (Supabase OAuth, oculto en la app instalada de iPhone) y gestión de tokens. |
| **Páginas legales** | [`src/pages/LegalPage.tsx`](./src/pages/LegalPage.tsx) · [`src/lib/legalPages.ts`](./src/lib/legalPages.ts) | Páginas públicas `/privacidad` y `/terminos` (con y sin sesión). |
| **Ayuda y contacto** | [`src/pages/HelpPage.tsx`](./src/pages/HelpPage.tsx) · [`src/lib/supportMessage.ts`](./src/lib/supportMessage.ts) | Pantalla `/ayuda` (desde Perfil; vuelve a `/perfil`): preguntas frecuentes, contacto y formulario de dudas o sugerencias que llega por correo al propietario. |
| **Hazte tester** | [`src/pages/TesterSignupPage.tsx`](./src/pages/TesterSignupPage.tsx) · [`src/lib/testerSignup.ts`](./src/lib/testerSignup.ts) | Página pública `/testers`: cómo instalar la app de prueba de Google Play, cómo usarla en iPhone y formulario para apuntarse como tester. |
| **Shell y Navegación** | [`src/components/layout/AppShell.tsx`](./src/components/layout/AppShell.tsx) | Cabecera unificada con logotipo **4 MILLS**, BottomNav de 3 pestañas (`Décimos`, `Premios`, `Alertas`) y campana de alertas con punto de prioridad. |
| **Anti-Caché PWA** | [`src/components/common/VersionBadge.tsx`](./src/components/common/VersionBadge.tsx) | Badge visual dinámico, diagnóstico y purga de caché/SW en 1 clic. |
| **Dashboard (Décimos)** | [`src/pages/TicketsPage.tsx`](./src/pages/TicketsPage.tsx) | Listado unificado de **Décimos** y **Participaciones** activas con gestos swipe y botón flotante `Añadir`. |
| **Premios** | [`src/pages/PrizesPage.tsx`](./src/pages/PrizesPage.tsx) · [`src/components/tickets/PrizesHeroCard.tsx`](./src/components/tickets/PrizesHeroCard.tsx) | KPIs de *Décimos Activos* y *Total Premios* e historial de escrutinio (`Todos`, `Premiados`, `Sin premio`). La lista principal usa las pestañas `Décimos · Participaciones · Premiados` con [`ListSummaryCard`](./src/components/tickets/ListSummaryCard.tsx) (v1.32.0). |
| **Tarjeta de Listado** | [`src/components/tickets/TicketListItemCard.tsx`](./src/components/tickets/TicketListItemCard.tsx) | Ficha resumen con distintivo interactivo **`SIN FIRMAR` / `FIRMADO`** hacia `?tab=certification` y acciones rápidas (`Compartir`, `Comprobar sorteo`). |
| **Alta de Décimos** | [`src/components/tickets/TicketFormModal.tsx`](./src/components/tickets/TicketFormModal.tsx) | Modal de captura (manual vs escaneo, de 1 a 10 décimos del mismo número) y llamada a RPC `create_ticket`. |
| **Escáner GS1-128 / QR** | [`src/components/tickets/BarcodeScannerModal.tsx`](./src/components/tickets/BarcodeScannerModal.tsx) · [`src/lib/selaeBarcodeParser.ts`](./src/lib/selaeBarcodeParser.ts) | Cámara con linterna, selector de foto y parser de códigos de SELAE. |
| **Canje de Invitaciones** | [`src/components/tickets/InviteClaimModal.tsx`](./src/components/tickets/InviteClaimModal.tsx) · [`src/pages/InvitePage.tsx`](./src/pages/InvitePage.tsx) | Previsualización y asignación/rechazo de participaciones por código, QR o enlace directo `/invite/:token`. |
| **Detalle del Décimo** | [`src/pages/TicketDetailPage.tsx`](./src/pages/TicketDetailPage.tsx) | Vista de **3 pestañas** (`Reparto`, `Certificación Legal`, `Historial`) con custodia protegida. |
| **Boleto Realista** | [`src/components/tickets/RealisticTicketCard.tsx`](./src/components/tickets/RealisticTicketCard.tsx) | Boleto vectorial con `SELLO DIGITAL` interactivo (`SIN FIRMAR` / `FIRMADO`) hacia certificación y activador oculto de 5 toques en `NÚMERO / SERIE / FRACCIÓN`. |
| **Certificación Legal** | [`src/components/tickets/LegalCertificationTab.tsx`](./src/components/tickets/LegalCertificationTab.tsx) · [`src/components/tickets/TicketPhotoCaptureModal.tsx`](./src/components/tickets/TicketPhotoCaptureModal.tsx) | Pestaña unificada con prueba gráfica compartida (`SHA-256`), Certificado Digital, Firma Manuscrita desplegable, solicitud de firma al depositario y descarga de PDF único. |
| **Firma Electrónica y Trazos** | [`src/components/tickets/CertificateSignModal.tsx`](./src/components/tickets/CertificateSignModal.tsx) · [`src/components/tickets/SignaturePadCanvas.tsx`](./src/components/tickets/SignaturePadCanvas.tsx) | Modal de firma con AutoFirma (escritorio y móvil) o archivo `.p12 / .pfx` y lienzo táctil manuscrito. |
| **Criptografía y PDF Legal** | [`src/lib/digitalSignature.ts`](./src/lib/digitalSignature.ts) · [`src/lib/legalCustody.ts`](./src/lib/legalCustody.ts) · [`src/lib/legalPdfGenerator.ts`](./src/lib/legalPdfGenerator.ts) | Procesamiento X.509/PKCS#7/PKCS#12 (`node-forge`), aislamiento por `participation_id` y generación del Certificado Legal PDF con `pdf-lib`. |
| **Comprobador de Premios**| [`src/components/tickets/PrizeCheckCard.tsx`](./src/components/tickets/PrizeCheckCard.tsx) | Consulta de premios en vivo, desglose de IRPF y confirmación de cobro. |
| **Cuadro de Propiedad** | [`src/components/tickets/OwnershipBreakdownCard.tsx`](./src/components/tickets/OwnershipBreakdownCard.tsx) | Gráfico Donut SVG (`100% Distribuido`), lista de cotitulares y renuncias. |
| **Reparto y Cuotas** | [`src/components/tickets/CreateParticipationSheet.tsx`](./src/components/tickets/CreateParticipationSheet.tsx) | Reparto a partes iguales (una sola vez) con absorción de redondeos. |
| **Compartir Invitación** | [`src/components/tickets/ShareInviteModal.tsx`](./src/components/tickets/ShareInviteModal.tsx) | Generación de enlace web, PIN de 6 dígitos, código QR y botón WhatsApp. |
| **Línea de Auditoría** | [`src/components/tickets/TicketAuditTimeline.tsx`](./src/components/tickets/TicketAuditTimeline.tsx) | Historial inmutable de eventos por décimo. |
| **Bandeja de Alertas** | [`src/pages/AlertsPage.tsx`](./src/pages/AlertsPage.tsx) | Notificaciones Realtime, marcado masivo y botones directos de renuncia. |
| **Historial de movimientos** (Centro de Auditoría) | [`src/pages/AuditPage.tsx`](./src/pages/AuditPage.tsx) | Las 4 Reglas de Oro, buscador global y filtrado por categorías. |
| **Perfil y Ajustes** | [`src/pages/ProfilePage.tsx`](./src/pages/ProfilePage.tsx) | Edición de perfil, avatar WebP, interruptor Push y test de notificación. |
| **Servicio Web Push** | [`src/services/push/pushSubscription.ts`](./src/services/push/pushSubscription.ts) · [`public/push-sw.js`](./public/push-sw.js) | Suscripción VAPID y manejador de notificaciones del Service Worker. |
| **Instalador PWA** | [`src/components/pwa/PwaInstallBanner.tsx`](./src/components/pwa/PwaInstallBanner.tsx) | Prompt nativo en Android y tutorial guiado en iOS Safari. |
| **Edge Functions y Motor** | [`supabase/functions/autofirma-relay/`](./supabase/functions/autofirma-relay/index.ts) · [`supabase/functions/verify-signature/`](./supabase/functions/verify-signature/index.ts) · [`supabase/functions/check-prizes/`](./supabase/functions/check-prizes/) · [`send-push/`](./supabase/functions/send-push/index.ts) · [`tester-signup/`](./supabase/functions/tester-signup/index.ts) · [`support-message/`](./supabase/functions/support-message/index.ts) · [`src/lib/historicalDraws.ts`](./src/lib/historicalDraws.ts) | Relay AutoFirma efímero, verificación en servidor de las firmas con certificado digital, comprobación oficial con motor histórico 2020-2025 Web Push asíncrono y avisos de nuevos testers y mensajes de ayuda. |
| **Migraciones SQL** | [`supabase/migrations/`](./supabase/migrations/) | Migraciones PostgreSQL (tablas, RLS, triggers y RPCs transaccionales). |

---

## 🛠️ Stack Tecnológico

- **Frontend:** React 18+, Vite 6, TypeScript, Tailwind CSS, Lucide React, `vite-plugin-pwa`.
- **Criptografía, PDF y Testing:**
  - `node-forge`: procesamiento de certificados X.509 y firmas PKCS#7/PKCS#12 (`.p12` / `.pfx` y retorno AutoFirma).
  - `pdf-lib`: generación íntegra en cliente del Documento Legal de Custodia PDF.
  - Web Crypto API (`SHA-256`): huella criptográfica de la fotografía del anverso del décimo.
  - Tests unitarios puros con Node.js Test Runner (`node --test --experimental-strip-types`; `jsdom` solo en tests de integración puntuales).
- **Backend:** Supabase Cloud (`xmdghpyfrblmtjtevtru`):
  - Base de datos PostgreSQL con políticas Row-Level Security (RLS) estrictas.
  - Funciones transaccionales RPC en PL/pgSQL (`SECURITY DEFINER`).
  - Triggers y suscripciones Realtime.
  - Web Push nativo mediante suscripciones VAPID y Edge Functions.
- **Fuentes de Datos de Lotería:** histórico embebido para sorteos pasados y API pública de El País (`api.elpais.com`) para sorteos en curso, con respaldo automático en el listado de RTVE (NumerosLoteriaNavidad) si El País falla.

---

## ⚙️ Variables de Entorno

Crear un archivo `.env` en la raíz (puedes copiar de `.env.example`):

```bash
VITE_SUPABASE_URL=https://xmdghpyfrblmtjtevtru.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtZGdocHlmcmJsbXRqdGV2dHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NjU2NzIsImV4cCI6MjExMDM0MTY3Mn0.W8VjcQB4nV8IPZGCKsAiZEF-xIza_CZMRdw8LY3f-QM
VITE_VAPID_PUBLIC_KEY=BJEnxKuSifaT3qA_Go4HgQ-TUhDy2_f_BowWw6e-SpMLfRNan7ly83swkhQYQ8bnetdwWC8a6RbMSB8lUoh_4b8
```

---

## ☁️ Despliegue en Producción (Vercel)

La aplicación está completamente optimizada para desplegarse en **Vercel** como Mobile-First PWA:

1. **Configuración del Proyecto en Vercel:**
   - **Framework Preset:** `Vite`
   - **Root Directory:** `./`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
2. **Variables de Entorno en Vercel Dashboard (`Settings` -> `Environment Variables`):**
   - `VITE_SUPABASE_URL` = `https://xmdghpyfrblmtjtevtru.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtZGdocHlmcmJsbXRqdGV2dHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NjU2NzIsImV4cCI6MjExMDM0MTY3Mn0.W8VjcQB4nV8IPZGCKsAiZEF-xIza_CZMRdw8LY3f-QM`
   - `VITE_VAPID_PUBLIC_KEY` = `BJEnxKuSifaT3qA_Go4HgQ-TUhDy2_f_BowWw6e-SpMLfRNan7ly83swkhQYQ8bnetdwWC8a6RbMSB8lUoh_4b8`
3. **Acceso con Google:** cliente OAuth web en Google Cloud con URI de redirección `https://xmdghpyfrblmtjtevtru.supabase.co/auth/v1/callback`, pantalla de consentimiento con el dominio `misdecimos.es` y las URLs `/privacidad` y `/terminos`, y proveedor Google activado en Supabase Auth con ese cliente. Las Redirect URLs de Supabase deben admitir `https://www.misdecimos.es/**`.
4. **Dominio:** producción en `https://www.misdecimos.es` (`misdecimos.es` redirige a `www`). Dominio registrado en DonDominio con renovación automática y DNS gestionado en Cloudflare (registros «DNS only»). La URL pública de la app está centralizada en `src/lib/appDomain.ts`. Al cambiar de dominio hay que actualizar también la *Site URL* y las *Redirect URLs* de Supabase Auth y el remitente SMTP (Resend).
5. **Mecanismo Anti-Caché y SPA:**
   - El archivo `vercel.json` garantiza que todas las rutas profundas (`/invite/:token`, `/billetes/:id`, etc.) se sirvan limpiamente sin errores 404.
   - Las cabeceras HTTP `Cache-Control: public, max-age=0, must-revalidate` sobre `sw.js`, `push-sw.js` y `manifest.webmanifest` aseguran que las actualizaciones se sirvan de inmediato a los clientes móviles sin retención en CDN ni navegadores.
   - Todas las rutas envían cabeceras de seguridad (`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`).

---

## 🧪 Entornos (producción y pre-producción)

| Entorno | Web | Supabase | Uso |
|---|---|---|---|
| Producción | `https://www.misdecimos.es` (rama `main`) | `xmdghpyfrblmtjtevtru` | Usuarios reales |
| Pre-producción (staging) | `https://dev.misdecimos.es` (rama `develop`) y previews de Vercel | `lpwhggayqccsmszijmqj` | Preparado; aún no forma parte del flujo |

- En Vercel, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` tienen un valor para *Preview* (staging) y otro para *Production* y *Development* (producción).
- Staging tiene el mismo esquema (mismas migraciones) y las mismas Edge Functions. La URL y la clave anon de cada proyecto se leen de Supabase Vault (`app_project_url`, `app_anon_key`); si no existen se usan las de producción.
- Para que el push funcione en staging hay que crear allí los secretos `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT`, y en Auth la *Site URL* y las *Redirect URLs* de `dev.misdecimos.es`.
- El proyecto de staging es del plan gratuito: se pausa tras 7 días sin actividad (se reactiva desde el panel de Supabase).

---

## 🤖 App Android (APK)

La app de Android es una **Trusted Web Activity** (TWA) generada con [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap). Abre `https://www.misdecimos.es` a pantalla completa con el motor de Chrome, así que cada despliegue en Vercel llega a la app sin publicar otro APK.

- Proyecto Gradle en `android/`; la configuración está en `android/twa-manifest.json` (paquete `es.misdecimos.app`).
- `public/.well-known/assetlinks.json` contiene la huella SHA-256 de la clave de firma. Si no coincide, la app muestra la barra de direcciones.
- En Google Play la app la firma Google (firma de aplicaciones de Play) y nuestro keystore es la clave de subida: `assetlinks.json` incluye las huellas de ambas.
- Páginas públicas que pide Google Play: `/privacidad` (política) y `/eliminar-cuenta` (eliminación de cuenta y datos).
- `/testers`: página para pasar a quien quiera probar la app (pasos para unirse a la prueba cerrada e instalarla, instalación en iPhone desde la web y formulario para apuntarse). El formulario llama a la Edge Function `tester-signup`, que guarda el correo en `tester_signups` y avisa por correo con Resend. Secretos en Supabase: `RESEND_API_KEY` (obligatorio), `TESTER_SIGNUP_TO` (destino, por defecto `testers@misdecimos.es`) y opcionalmente `TESTER_SIGNUP_FROM` y `TESTER_IP_SALT`. Se despliega con `verify_jwt` desactivado.
- `/ayuda`: preguntas frecuentes, contacto y formulario de dudas o sugerencias (requiere sesión). Llama a la Edge Function `support-message` (`verify_jwt` activado), que guarda el mensaje en `support_messages` y lo envía con Resend. Secretos: `RESEND_API_KEY` (el mismo), y opcionalmente `SUPPORT_TO` (destino, por defecto `soporte@misdecimos.es`) y `SUPPORT_FROM`.
- La clave de firma (`*.keystore`) y su contraseña **no se versionan**. Sin ellas no se puede actualizar la app instalada ni publicarla en Google Play.

Compilar (requiere JDK 17+, Android SDK con la plataforma 36 y build-tools 35):

```bash
cd android
echo "sdk.dir=$ANDROID_HOME" > local.properties
./gradlew assembleRelease
zipalign -f -p 4 app/build/outputs/apk/release/app-release-unsigned.apk aligned.apk
apksigner sign --ks /ruta/misdecimos-release.keystore --ks-key-alias misdecimos --out MisDecimos.apk aligned.apk
```

Al cambiar `twa-manifest.json` (nombre, colores, iconos), regenerar el proyecto con `npx @bubblewrap/cli update` y subir `appVersionCode`.

---

## 🚀 Scripts Disponibles

```bash
# Instalar dependencias
npm install

# Modo desarrollo
npm run dev

# Ejecutar suite de tests unitarios (node --test --experimental-strip-types)
npm test

# Verificación de tipos TypeScript
npm run typecheck

# Análisis estático (ESLint 9: TypeScript + React Hooks)
npm run lint

# Compilar para producción (incluye PWA)
npm run build

# Previsualizar build de producción
npm run preview

# Respaldo de base de datos previo a migraciones SQL (recomendado; obligatoriedad suspendida temporalmente, ver AGENTS.md)
npm run db:backup
```

---

## 🛡️ Gobernanza y Flujo de Trabajo

Este proyecto implementa **Git Flow estricto** y reglas de gobernanza detalladas en [AGENTS.md](AGENTS.md). Toda modificación debe partir de `develop` en ramas `feat/<nombre>` o `fix/<nombre>`.
