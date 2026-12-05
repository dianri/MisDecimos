# 📱 Manual Funcional de Pantallas y Flujos de Usuario — MisDecimos

Este documento proporciona una guía detallada y exhaustiva sobre el funcionamiento, propósitos, controles interactivos y código fuente de cada pantalla, modal y flujo dentro de **MisDecimos**.

---

## 📑 Índice de Pantallas

1. [Acceso y Autenticación (Login)](#1-acceso-y-autenticación)
2. [Estructura Base y Navegación (AppShell)](#2-estructura-base-y-navegación)
3. [Dashboard Principal: Mis Décimos Compartidos](#3-dashboard-principal-mis-décimos-compartidos)
4. [Detalle del Décimo y Gestión de Cuotas](#4-detalle-del-décimo-y-gestión-de-cuotas)
5. [Bandeja de Alertas y Notificaciones](#5-bandeja-de-alertas-y-notificaciones)
6. [Centro Global de Auditoría y Trazabilidad](#6-centro-global-de-auditoría-y-trazabilidad)
7. [Mi Perfil, PWA y Ajustes](#7-mi-perfil-pwa-y-ajustes)

---

## 1. Acceso y Autenticación

- **Componente Principal:** [`src/pages/LoginPage.tsx`](../src/pages/LoginPage.tsx)
- **Contexto de Estado:** [`src/context/AuthContext.tsx`](../src/context/AuthContext.tsx)
- **Librería de Backend:** Supabase Auth (`auth.signInWithOtp`, `auth.verifyOtp`, `auth.signInWithOAuth` con Google)
- **Páginas legales públicas:** [`src/pages/LegalPage.tsx`](../src/pages/LegalPage.tsx) en `/privacidad` y `/terminos`
- **Ayuda y sugerencias:** [`src/pages/HelpPage.tsx`](../src/pages/HelpPage.tsx) en `/ayuda` (alias `/soporte` y `/contacto`)
- **Hazte tester:** [`src/pages/TesterSignupPage.tsx`](../src/pages/TesterSignupPage.tsx) en `/testers` (alias `/tester` y `/probar`)

```mermaid
flowchart TD
    A["Usuario introduce Email"] --> B["Llamada a supabase.auth.signInWithOtp"]
    B --> C["Código de 6 dígitos enviado por email"]
    C --> D["Paso 2: Formulario de 6 dígitos OTP"]
    D --> E{"verifyOtp con type: 'email'"}
    E -- Éxito --> H["Sesión iniciada / AuthContext"]
    E -- Error --> F{"Reintento con type: 'signup'"}
    F -- Éxito --> H
    F -- Error --> G["Error visible en pantalla"]
    H --> I{"¿Invitación en sessionStorage?"}
    I -- Sí --> J["Abre modal de reclamación de invitación"]
    I -- No --> K["Dashboard principal"]
```

### Funcionalidad y Controles:
1. **Introducción de Correo Electrónico y Aceptación de Términos:**
   - Cabecera: logotipo, **Mis Décimos** y el subtítulo *«Gestiona y comparte tus décimos de Lotería»*. Bajo el campo de correo: *«Te enviaremos un código temporal de 6 dígitos»*.
   - Valida el formato del email y exige marcar el *checkbox* **`He leído y acepto los Términos y Condiciones de uso`** antes de ejecutar `signInWithOtp({ email, options: { shouldCreateUser: true } })`.
   - Al pulsar el enlace subrayado **`Términos y Condiciones de uso`**, abre `<TermsAndConditionsModal />` (`z-50`, integrado con `useModalBackHandler`) con los 7 apartados completos y botón **`Aceptar y cerrar`** que marca el check y guarda `CURRENT_TERMS_VERSION` (`2026-11-v1`) en `localStorage` (`misdecimos_terms_accepted_version`), autorrellenándolo en accesos posteriores del mismo dispositivo. Tras verificar OTP, `AuthContext` sincroniza `terms_accepted_at` y `terms_version` en `public.profiles`.
   - Si la URL de entrada contiene un parámetro de invitación `?invite=TOKEN` o `/invite/:token`, [`AuthContext.tsx`](../src/context/AuthContext.tsx) lo persiste en `sessionStorage` (`pending_invite_token`) para reanudar la reclamación inmediatamente tras autenticarse.
2. **Entrada de Código OTP de 6 Dígitos:**
   - Tras enviar el código solo se muestra el recuadro verde *«Introduce el código de 6 dígitos enviado a <correo>»* (sin la etiqueta «Código de verificación»).
   - 6 inputs numéricos independientes con avance y retroceso automático de cursor (`focus`), soporte completo para pegar (*paste*) un código de 6 dígitos copiado del portapapeles.
   - **Mecanismo de Doble Verificación Anti-Fallo:** Se invoca `supabase.auth.verifyOtp` con `type: 'email'`. Si Supabase rechaza la petición porque el usuario es un registro nuevo no confirmado, se reintenta automáticamente con `type: 'signup'`.
3. **Temporizador de Reenvío:**
   - Cuenta atrás regresiva de 60 segundos antes de permitir reenviar el código.
   - Botón *"Cambiar correo"* para retroceder de paso en caso de errata.
4. **Botón de Instalación PWA (`Instalar aplicación`) en Login:**
   - Cuando la app se abre desde un navegador (`!isStandalone`), `LoginPage.tsx` muestra el botón **`Instalar aplicación`** sobre el pie informativo. Si `beforeinstallprompt` ya está capturado, lanza el diálogo nativo en un toque; si aún no está disponible (iOS Safari, navegador integrado de WhatsApp/Telegram o Android antes del Service Worker), abre `<PwaInstallBanner />` con la guía adaptada al dispositivo (y se actualiza a instalación en 1 toque si llega `misdecimos:pwa-prompt-ready`).
   - Se mantiene tal cual. Desde la v1.17.1 ya **no** se muestra el instalador automático después de iniciar sesión: la instalación se ofrece al entrar (punto 4.1).
4.1. **Oferta de instalación al pulsar `Verificar y entrar` (`<InstallAppOfferModal />`, v1.17.1):**
   - Si el código tiene 6 dígitos y la app no está instalada (no *standalone*, `getInstalledRelatedApps` vacío) ni se marcó antes «No volver a mostrar», se abre un modal centrado con el logotipo, **«Instala Mis Décimos»**, el botón grande dorado **`Instalar la aplicación`**, el enlace discreto **`Ahora no, seguir en el navegador`** y la casilla **`No volver a mostrar`** (`localStorage` `misdecimos_login_install_offer_never`).
   - **Instalar:** lanza el diálogo nativo si está disponible y continúa con la verificación; si no (iOS, navegadores integrados), muestra la guía de instalación y verifica el código al cerrarla. **Ahora no:** cierra y entra con normalidad. En ambos casos se respeta la casilla.
4 bis. **Diseño de la pantalla de entrada (v1.30.0):** sin tarjeta contenedora, integrada con el fondo: logotipo, «Mis Décimos» y el lema; debajo, **`Continuar con Google`** (primero) y **`Código por correo`**, dos botones blancos del mismo tamaño (gris oscuro en modo oscuro). «Código por correo» despliega en su lugar el campo **Correo electrónico** y el botón dorado **`Enviar código`** (si no hay botón de Google, el campo aparece ya abierto). Tras una línea fina, la casilla de **Términos y Condiciones**, común a todos los métodos; abajo, «Instalar aplicación» y los enlaces legales.
4 ter. **Enlace del correo (v1.30.1):** el botón del correo abre `www.misdecimos.es/entrar`; con la app de Android instalada se abre directamente en la app y entra sin pasar por la pantalla de acceso (mientras se valida se ve «Cargando Mis Décimos...»). Si el enlace ya se usó o caducó, la pantalla de entrada muestra en rojo *«El enlace del correo ya se ha usado o ha caducado. Pide un código nuevo y escríbelo en la app.»*.
5. **Continuar con Google:**
   - Primer botón de la pantalla, blanco y con el logotipo oficial multicolor. Exige el mismo *checkbox* de Términos que el código por correo.
   - Al pulsarlo muestra **«Redirigiendo a Google...»** y llama a `signInWithOAuth({ provider: 'google', options: { redirectTo: <misma ruta>, queryParams: { prompt: 'select_account' } } })`. Se vuelve a la misma URL (p. ej. `/invite/:token`), donde el cliente de Supabase recoge la sesión (`detectSessionInUrl`, flujo implícito, el mismo que el enlace del correo).
   - Si se cancela o falla, la URL trae `error`/`error_description`: se muestra un mensaje en español en el recuadro rojo (*«Has cancelado el acceso con Google…»*, *«No se ha podido iniciar sesión con Google…»*) y se limpia la URL.
   - **Oculto en la app instalada en iPhone/iPad** (modo *standalone* de iOS): allí el acceso con Google se abriría en Safari y la sesión no volvería a la app. En Safari normal y en Android sí aparece.
   - Si el correo de Google ya tenía cuenta, Supabase vincula ambas identidades al mismo usuario. En **Perfil**, bajo el correo, se muestran los **Métodos de acceso** vinculados (*Código por correo · Google*).
5 bis. **Entrar con contraseña (v1.23.0):**
   - Enlace discreto subrayado **`Entrar con contraseña`** bajo los métodos de acceso, **solo en la app de Android** (TWA o app instalada en Android) o en la web con **`?acceso=revisor`** (v1.30.0); en el resto de la web no aparece. Abre un paso con **Correo electrónico**, **Contraseña**, la nota *«Solo para cuentas con contraseña asignada. Si no tienes una, entra con el código por correo.»*, el botón dorado **`Entrar`** y **`Volver`**; la casilla de Términos es la común.
   - Llama a `signInWithPassword`. Con datos erróneos muestra *«Correo o contraseña incorrectos.»*. No hay registro ni recuperación de contraseña: sirve para cuentas creadas por el administrador en Supabase (la de los revisores de Google Play).
6. **Eliminar la cuenta (v1.24.0):** la página pública `/eliminar-cuenta` (mismo diseño que Privacidad y Términos, icono `UserX`) explica cómo solicitarlo, qué datos se eliminan, cuáles se conservan y durante cuánto tiempo, y cómo borrar solo algunos datos. Desde **Perfil**, el bloque **`Eliminar mi cuenta`** (texto rojo, se despliega al tocarlo) resume el plazo de 30 días, enlaza **`Ver qué se borra y qué se conserva`** y el botón rojo **`Solicitar la eliminación`** abre un correo ya redactado a `privacidad@misdecimos.es`.
6 bis. **Hazte tester (v1.25.0):** página pública `/testers`, sin sesión, para pasar a quien quiera probar la app Android. De arriba abajo:
   - Cabecera con el logo, qué es la app y tres accesos rápidos: **`Ya me has añadido: instalar`**, **`Quiero apuntarme`** y **`Tengo iPhone`**.
   - **«¿Ya te he añadido como tester? Instálala así»:** 4 pasos numerados. 1) botón **`Unirme a la prueba`** (enlace de pruebas de Google Play) y captura de «Become a tester»; 2) captura de «You are a tester»; 3) botón **`Instalar desde Google Play`** y captura de «Mis Décimos (acceso anticipado)»; 4) no desinstalarla en 14 días. Aviso ámbar: si el paso 1 da error, el correo aún no está en la lista.
   - **«¿Para qué sirve Mis Décimos?»:** 4 ventajas con iconos y dos capturas de la app con datos de ejemplo.
   - **«¿Aún no estás en la lista? Apúntate»:** correo de Google (aviso si no es Gmail), nombre opcional, casillas **Tengo un móvil Android** y aceptación de la Política de Privacidad, y botón **`Apuntarme como tester`**. Al enviarlo muestra «¡Enviado! Ya tengo tu correo…» con la recomendación de mirar el correo no deseado. Con el mismo correo se puede enviar hasta 3 veces; al cuarto intento aparece en rojo «Ya has enviado tu correo varias veces y no se mandarán más avisos con este correo. Espera mi respuesta y revisa también la carpeta de correo no deseado (spam).» y el formulario se conserva.
   - **«¿Tienes iPhone?»:** no hay app nativa; se usa la web y se puede instalar desde Safari en 4 pasos (abrir la web, **Compartir**, **«Añadir a pantalla de inicio»**, **«Añadir»**).
   - **Preguntas rápidas** y enlaces a Privacidad y Términos.
6 ter. **Ayuda y sugerencias (v1.26.0):** desde **Perfil**, la fila **`Ayuda, dudas y sugerencias`** (encima de «Eliminar mi cuenta») abre `/ayuda`. De arriba abajo:
   - Enlace **`Volver a Mis Décimos`** y cabecera «Ayuda y sugerencias».
   - **Preguntas frecuentes:** acordeón (qué es la app, añadir décimos, compartir, comprobar premios, quién cobra, «Certificar», avisos, iPhone, privacidad y borrar la cuenta).
   - **«Envíame tu duda o sugerencia»:** con sesión, píldoras de tipo (**Duda**, **Sugerencia**, **Algo no funciona**, **Otro**), **Asunto**, **Mensaje** con contador `0/2000` y botón **`Enviar`**. Al enviarlo: «¡Enviado! Gracias por escribirme…» y **`Enviar otro mensaje`**. Los errores (texto corto, demasiados envíos seguidos) aparecen en un recuadro ámbar. Sin sesión se muestra el botón **`Iniciar sesión`** y el correo de contacto.
   - **Contacto:** `soporte@misdecimos.es` y `privacidad@misdecimos.es`, y enlaces a la app de Android (`/testers`), Privacidad, Términos y Eliminar cuenta.
7. **Enlaces legales:** el pie de la tarjeta solo contiene los enlaces **`Privacidad`** y **`Términos`** a las páginas públicas `/privacidad` y `/terminos` (tarjeta con el estilo de la app, botón **`Volver a Mis Décimos`** y enlace cruzado entre ambas). Se muestran con o sin sesión iniciada; los Términos son exactamente los que se aceptan al entrar.
8. **Versión:** la versión en ejecución se consulta en el `<VersionBadge />` fijo (ya no hay pie «Plataforma segura» en el acceso).

---

## 2. Estructura Base y Navegación

- **Componente Contenedor:** [`src/components/layout/AppShell.tsx`](../src/components/layout/AppShell.tsx)
- **Badge Anti-Caché:** [`src/components/common/VersionBadge.tsx`](../src/components/common/VersionBadge.tsx)

### Elementos de la Interfaz:
1. **Cabecera Superior Fija con Safe-Area Dinámica y Navegación Adaptativa:**
   - **Diseño Visual "Titanio, Oro Cava y Verde Granito" (Claro / Oscuro OLED):** La interfaz aplica superficies `#F5F5F7` / `#FFFFFF` en modo claro y `#000000` / `#1D1D1F` en modo oscuro OLED, con botones primarios y cotitulares en Oro Cava (`#C5A880`), estados validados/propietario en Verde Granito (`#3A5245` / `#4E6E5D`), acciones destructivas/renuncias en Rojo Coral (`#D04848`) y selector rápido de apariencia (`Claro` / `Oscuro` / `Sistema`) en **Mi Perfil**.
   - **Campana de Alertas Estilo Apple y Botón de Compartir App (`standalone`):** El icono `Bell` en la barra superior y `BottomNav` se muestra en trazo fino (`1.75px`) sin relleno fuera de `/alertas` y relleno cuando está activa, sustituyendo el contador numérico por un punto de `7px × 7px` con efecto *cutout* y prioridad cromática (`#D04848` crítica, `#3A5245` premio, `#C5A880` general). Cuando la app se ejecuta instalada en modo `standalone` (`isStandalone === true`), se muestra inmediatamente a la izquierda de la campana el botón `Share2` (`Compartir aplicación`) que invoca `navigator.share` o copia el enlace canónico al portapapeles como respaldo.
   - **Gestos Swipe en Listado Principal (`TicketsPage.tsx`):** Tanto las tarjetas de `DÉCIMO` como las de `PARTICIPACIÓN` muestran filos laterales (`#3A5245` izquierdo para **Archivar** al deslizar a la derecha; `#D04848` derecho para **Eliminar** en décimos propios o **Renunciar** en participaciones al deslizar a la izquierda).
   - **Padding y Área Segura:** Padding superior dinámico `pt-[calc(0.875rem+env(safe-area-inset-top))] pb-3.5 px-4 sm:px-6` que garantiza 14 px de aire vertical en escritorio y dispositivos sin notch, y absorbe fluidamente la zona del notch/isla dinámica en iOS y Android sin encajonar el contenido.
   - **Diseño Adaptativo Móvil vs Escritorio:**
     - **Izquierda Unificada (Marca e Inicio `/`):** En todos los dispositivos (móvil y escritorio), la cabecera muestra a la izquierda el logotipo oficial **4 MILLS** (`/logo-4mills.png`, bola de madera de bombo dentro de un squircle oscuro `w-9 h-9 rounded-xl object-contain shadow-sm`) acompañado del nombre de la marca en negrita (`MisDecimos`), funcionando como enlace interactivo directo a la pantalla principal (`/`) o ejecutando scroll suave hacia arriba si ya se está en ella.
     - **Dispositivos Móviles (`< 768px`):** En la esquina superior derecha muestra el botón compacto de usuario (avatar circular de 32 px + nombre recortado hasta 110 px sin email para evitar solapamientos en pantallas estrechas), con indicador de estado activo al encontrarse en **Perfil** o **Auditoría**, manteniendo las tres secciones principales (**Décimos**, **Premios** y **Alertas**) en la barra inferior para máxima ergonomía táctil.
     - **Navegadores de Escritorio (`>= 768px`):** En la parte derecha integra el menú horizontal con accesos a **Décimos**, **Premios** y **Alertas** (con badge dinámico de notificaciones sin leer), un separador vertical sutil (`h-6 w-px bg-gray-200`) y el botón compacto de usuario (avatar circular de 32 px + nombre de usuario), con indicador activo verde (`bg-[#2E6146]/[0.08] ring-1 ring-[#2E6146]/30`) al navegar a **Perfil** o **Auditoría**.
   - **Centralización de Cierre de Sesión:** El botón de salida se mantiene centralizado en la pantalla de **Perfil** para evitar clics accidentales.
2. **Barra Inferior Móvil (`BottomNav`) de 3 Pestañas y Respuesta Responsive:**
   - En dispositivos móviles (`< 768px`), la navegación se realiza mediante la barra fija inferior (`md:hidden`) en rejilla simétrica `grid-cols-3` con altura táctil mínima `min-h-[44px]`: **Décimos** (`<DecimoIcon />`, ruta `/`), **Premios** (`Trophy`, ruta `/premios`) y **Alertas** (`Bell` con contador de no leídas, ruta `/alertas`).
   - En ordenadores y tabletas (`>= 768px`), la barra inferior se oculta automáticamente y el relleno inferior de la pantalla se reduce (`pb-24 md:pb-10`), posicionando los toasts flotantes de forma ergonómica (`bottom-20 md:bottom-6`).
   - **Historial Completo de Navegación:** El cambio de pestaña añade entradas al historial de navegación (sin `replace: true`), permitiendo que el botón o gesto "Atrás" de Android regrese naturalmente a la vista anterior.
3. **Gestión del Botón Atrás de Android y Protección contra Cierre PWA (`useAndroidBackNavigation` y `useModalBackHandler`):**
   - **Cierre Natural de Modales y Sheets:** Al abrir cualquier diálogo (`TicketFormModal`, `CreateParticipationSheet`, `BarcodeScannerModal`, `ShareInviteModal`, `InviteClaimModal`, `CertificateSignModal`, `TicketPhotoCaptureModal` o el modal de `<VersionBadge />`), pulsar el botón Atrás cierra limpiamente el modal sin abandonar la pantalla actual ni cerrar la aplicación.
   - **Navegación Interior:** En pantallas secundarias (`/alertas`, `/auditoria`, `/perfil`, `/billetes/:id`), pulsar Atrás regresa a la pantalla previa. Si se accedió por enlace profundo o notificación sin historial (`idx === 0`), redirige a la raíz `/` en vez de cerrar la PWA.
   - **Guardia Centinela en Ruta Raíz y Confirmación Doble Tap:** En la vista principal (`/`), el primer toque de Atrás muestra un toast flotante (`z-50`, encima de `BottomNav`): *"Pulsa atrás de nuevo para cerrar la aplicación"*. Si se pulsa de nuevo en menos de 2,5 segundos, la aplicación se cierra; si no, el aviso desaparece y la protección se rearma automáticamente.
4. **Componente `<VersionBadge />` (píldora flotante exclusiva en `Mi Perfil`):**
   - Renderizado como píldora compacta flotante en la esquina inferior derecha (`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 z-30`) exclusivamente dentro de [`ProfilePage.tsx`](../src/pages/ProfilePage.tsx) (`variant="floating"`), encima de `BottomNav` sin solaparlo. Muestra punto de red, `vX.Y.Z` y `· <git-hash>`.
   - Al pulsar, abre el modal *Diagnóstico de Versión* con la fecha de build y el botón en Oro Cava *"Forzar actualización y limpiar caché"*, que vacía `CacheStorage`, desregistra Service Workers y redirige limpiamente a `'/'` (`window.location.replace('/')`) apoyado en el rewrite SPA de `vercel.json`.
   - **Ciclo de vida `autoUpdate` global (`useAutoAppUpdate` en `App.tsx`):** El hook global comprueba el Service Worker y `/version.json?t=...` (`cache: 'no-store'`) al arrancar, al volver a primer plano (`visibilitychange`) y cada 5 minutos. Si sube la versión **Major** o **Minor** (`requiresAutomaticReload`), muestra el toast breve *«Actualizando Mis Décimos a la versión X.Y.Z...»* y recarga tras 800 ms conservando la sesión (`localStorage`), respetando un guardia anti-bucle de 30 s en `sessionStorage` y evitando recargar con modales o inputs activos. Además, el modal de `<VersionBadge />` consulta `/version.json` para ofrecer actualización en 1 toque si hay nueva versión.
5. **Onboarding Inteligente de Notificaciones Push (`<PushPermissionModal />` y `usePushPermissionPrompt`):**
   - **Solicitud No Intrusiva:** Dispara un modal adaptado a móvil (`z-50` sobre `BottomNav` con soporte de botón Atrás nativo) tras 1,5 segundos en la primera visita del usuario (`dismissals === 0`) o de forma contextualizada si recibe notificaciones sin leer (`unreadCount > 0`) sin tener el servicio push activado.
   - **Límite de 3 Cancelaciones:** Controla los descartes en `localStorage` por `user.id` con guardias en `sessionStorage` para no repetir preguntas en la misma sesión. Al alcanzar 3 cancelaciones o si el permiso es denegado en el navegador, el sistema no vuelve a solicitarlo de forma automática.
   - **Aviso Informativo con Enlace a Perfil:** Al pulsar *"Ahora no"* o cerrar el modal, se despliega un toast durante 5 segundos informando: *"No recibirás notificaciones push en este dispositivo. Siempre puedes activarlas o desactivarlas en tu Perfil."*, con enlace directo para navegar a `/perfil`.
6. **Instalador y Banner PWA Multiplataforma (`<PwaInstallBanner />` y `usePwaInstallPrompt`):**
   - **Desde la v1.17.1 `AppShell` no muestra el banner automático tras iniciar sesión**; la instalación se ofrece al pulsar `Verificar y entrar` (sección 1, punto 4.1) y con el botón `Instalar aplicación` del acceso y del Perfil. Lo siguiente describe el banner y la detección que siguen usando esos botones.
   - **Detección Avanzada de Instalación:** Integra comprobación síncrona de modo standalone y asíncrona mediante `navigator.getInstalledRelatedApps()`, apoyado en el Web App Manifest oficial con `"id": "/"` y `"related_applications"`.
   - **Anti-Redundancia en Navegadores Chromium:** En Chrome/Edge/Brave/Samsung Internet, donde el navegador suprime el evento `beforeinstallprompt` si la app ya está instalada, el sistema nunca muestra automáticamente la guía manual de los tres puntos. Solo se activa si `deferredPrompt` está disponible de forma nativa.
   - **Recuperación tras Desinstalación y Caducidad Temporal (7 días):** Cuando la aplicación se ejecuta en modo navegador (`!display-mode: standalone` y `!navigator.standalone`), limpia automáticamente cualquier marca previa de instalación (`misdecimos_pwa_installed`) en `localStorage`. El botón secundario *«Ahora no»* (o *«Entendido»* en guías manuales) registra una caducidad temporal de **7 días** (`PWA_DISMISS_TTL_MS`) en `misdecimos_pwa_prompt_dismissed` en lugar de un bloqueo permanente.

---

## 3. Dashboard Principal: Mis Décimos Compartidos

- **Página:** [`src/pages/TicketsPage.tsx`](../src/pages/TicketsPage.tsx)
- **Tarjeta de Listado:** [`src/components/tickets/TicketListItemCard.tsx`](../src/components/tickets/TicketListItemCard.tsx)
- **Modal de Registro:** [`src/components/tickets/TicketFormModal.tsx`](../src/components/tickets/TicketFormModal.tsx)
- **Escáner de Código de Barras / QR:** [`src/components/tickets/BarcodeScannerModal.tsx`](../src/components/tickets/BarcodeScannerModal.tsx)
- **Parser Oficial GS1-128:** [`src/lib/selaeBarcodeParser.ts`](../src/lib/selaeBarcodeParser.ts)
- **Modal de Reclamación:** [`src/components/tickets/InviteClaimModal.tsx`](../src/components/tickets/InviteClaimModal.tsx)

### Pestañas del Dashboard (`TicketsPage.tsx`) y Pantalla `Premios` (`PrizesPage.tsx`):
- **Pantalla Principal (`/` — Décimos):** Listado ordenado por fecha de sorteo (excluyendo los archivados) con barra de pestañas (`Décimos | Participaciones | Premiados`, en ese orden y con contador; v1.32.0). Cada pestaña muestra arriba una tarjeta resumen discreta (`<ListSummaryCard />`): **Décimos** (los que guardas tú, compartidos o no; pestaña por defecto) → `Jugado` (tu parte, en dorado) y barra `Compartidos: X de Y`; **Participaciones** (las que te dan otras personas) → `Jugado` (en verde) y barra `Firmados: X de Y` (participaciones en las que has firmado el acuerdo, táctil o con certificado; v1.34.0); en tus décimos repartidos la tarjeta añade bajo el sorteo la línea `Compartido con N` (personas con participación aceptada); **Premiados** (`<PrizesHeroCard />`) → solo `Ganado` en la píldora verde y barra `Cobrado: … €` con porcentaje. Las tarjetas de décimo no llevan el rótulo «Número»: si hay varios décimos del mismo número se muestra `×N` junto al número, solo al propietario; en las participaciones, «Participación» es texto (icono de personas, sin aspecto de botón). Las acciones de deslizar (verde Archivar, rojo Eliminar/Renunciar) solo se pintan al deslizar y su color pasa por debajo de las esquinas redondeadas de la tarjeta (sin huecos claros, v1.34.0); la primera vez que se ve la lista con tarjetas (una sola vez por dispositivo, nunca con un modal abierto) la primera tarjeta se desliza sola a ambos lados y aparece encima de la lista el aviso *«Desliza las tarjetas a los lados para ver más opciones»* unos segundos; un toque la detiene y con «reducir movimiento» solo se muestra el texto; en reposo la tarjeta tiene un borde neutro. El botón flotante **`Añadir`** va sobre una franja del color del fondo para que los décimos no se vean por debajo. Al pulsar «Comprobar sorteo» antes de la fecha aparece un aviso con los colores de la app (crema y dorado en claro, gris oscuro y dorado en oscuro). Al abrir un décimo y volver desde **Detalles**, conserva la pestaña activa y restaura instantáneamente la posición exacta del décimo en la lista (`ticketListScrollHelper.ts` + caché *stale-while-revalidate*). Al archivar un décimo vía swipe, muestra el toast *"Décimo archivado en tu cuenta. Puedes consultarlo en Mi Perfil."*. En la vista de detalle, **Propiedad y Reparto** incluye el botón **`Repartir mi X %`** (v1.29.0, antes «Crear participación») cuando el propietario tiene porcentaje libre y la cabecera muestra la etiqueta **`ARCHIVADO`** si corresponde.
- **Pantalla Premios (`/premios` — [`src/pages/PrizesPage.tsx`](../src/pages/PrizesPage.tsx)):**
  - **Bloque Superior — Tarjetas KPI:**
    - **Décimos Activos:** Suma los décimos propios no archivados más las participaciones no archivadas en estado `ACEPTADA` (excluyendo `RENUNCIADA`, `PENDIENTE`, `CANCELADA`, `RECHAZADA` y archivados).
    - **Total Premios:** Suma en euros (`€`) la cuota proporcional exacta del usuario (`porcentaje_usuario %` sobre `prize_amount_cents`) de todos sus décimos y participaciones activas premiadas.
  - **Bloque Inferior — Historial de Escrutinio (`Todos`, `Premiados`, `Sin premio`):**
    - Muestra primero los décimos premiados de mayor a menor importe (con categoría oficial y cuota del usuario) y a continuación los ya comprobados sin premio (`Comprobado · Sin premio`, `0,00 €`) ordenados del sorteo más reciente al más antiguo. Al pulsar cualquier fila navega a `/billetes/:id`.
- **Listado Principal Único y Unificado:** `TicketsPage.tsx` muestra en una sola lista unificada todos los décimos propios activos y las participaciones aceptadas activas sin pestañas ni filtros superiores; los décimos archivados se consultan, restauran o eliminan desde **Mi Perfil** (`/perfil`).
- **Diseño de Tarjetas en el Listado (`<TicketListItemCard />`):**
  - **Icono Oficial de Décimo (`<DecimoIcon />`):** Representación rectangular limpia sin muescas laterales de tómbola, con marco interior, sello circular y líneas de numeración (usado también en la navegación inferior y pestañas).
  - **Filos Laterales de Deslizamiento:** Borde izquierdo verde (`border-l-4 border-l-emerald-600`) y derecho rojo (`border-r-4 border-r-rose-500`) en cada tarjeta (`rounded-2xl overflow-hidden`) indicando visualmente los gestos de **Archivar** y **Eliminar**.
  - **Tarjetas Pendientes o No Premiadas:** Contenedor blanco minimalista (`bg-white rounded-2xl`), icono de décimo o archivo en esquina superior izquierda, recuadro de número central en gris claro (`bg-gray-50/90`) y pie de tarjeta con botones de acción rápida aislados.
  - **Tarjetas Premiadas Destacadas (`prize_amount_cents > 0`):**
    - **Acabado Celebratorio Dorado/Esmeralda:** Fondo con degradado sutil (`bg-gradient-to-br from-amber-50/90 via-white to-emerald-50/75`), borde doble destacado (`border-2 border-amber-400/85`), halo suave (`ring-2 ring-amber-300/25 shadow-md shadow-amber-900/5`) y franja superior de acento degradado (`from-amber-400 via-yellow-400 to-emerald-500`).
    - **Icono y Badge Ganador:** Icono superior izquierdo de trofeo dorado (`bg-amber-100 text-amber-700 border border-amber-300/80`) y badge dinámico **`¡PREMIADO!`** (o **`LIQUIDADO`**) en degradado dorado/ámbar con icono `Sparkles`.
    - **Banner de Premio Integrado:** Recuadro destacado verde esmeralda (`bg-emerald-600/10 border border-emerald-500/25 rounded-2xl`) con icono `Trophy` que resalta con gran jerarquía el importe personal del usuario (ej. **`750,00 € tuyos`**) y el premio total del décimo (`Décimo: 1.000,00 €`). En caso de participación renunciada previa, muestra de forma transparente `Cuota: Renunciada (0,00 €)`.
    - **Consistencia Total:** Se aplica con idéntico diseño en el listado principal unificado, en **Premios** y en **Décimos archivados** dentro de **Mi Perfil**.

### Acciones en Tarjetas y Botón Principal:
- **Gestos Swipe en Tarjetas (`<SwipeableTicketCard />`):**
  - **Comportamiento del gesto (v1.21.3, `useSwipeGesture`, compartido con `<SwipeableShareCard />`):** se puede empezar sobre cualquier parte de la tarjeta, botones incluidos; basta un gesto algo más horizontal que vertical; al soltar decide la posición y la velocidad (un gesto corto y rápido también abre); una tarjeta abierta, al deslizar al contrario, se cierra sin saltar a la otra acción; el clic que llega tras arrastrar no navega ni pulsa botones internos.
  - **Deslizar hacia la derecha:** Revela en el fondo izquierdo el botón **Archivar** / **Restaurar** (la acción se ejecuta únicamente al pulsar el botón).
  - **Deslizar hacia la izquierda:** Revela en el fondo derecho el botón **Eliminar** (o **Renunciar** en participaciones), que abre el diálogo modal propio `<ConfirmActionModal />` con botón Atrás Android integrado antes de ejecutar la acción.
  - Solo una tarjeta permanece abierta a la vez; pulsar una tarjeta abierta cierra el desplazamiento sin navegar.
- **Acciones Rápidas en Cada Tarjeta (`<TicketListItemCard />`):**
  - **Escudo de firma junto al número (v1.17.1):** icono `ShieldCheck` a la derecha del número del décimo, como botón independiente (`data-no-card-nav="true"`, `e.stopPropagation()`): **verde** si existe certificación digital o firma manuscrita del depositario y **gris** si no (`aria-label` *«Firmado · Abrir certificación»* / *«Sin firmar · Abrir certificación»*). Sustituye al antiguo badge `Firmado` / `Sin firmar`. Al pulsarlo navega directamente al detalle del décimo abriendo la pestaña **Certificación Legal** (`/billetes/:id?tab=certification`).
  - **Botón `Compartir`** (solo texto, sin icono): Situado a la derecha de la fecha del sorteo (con `e.stopPropagation()`). Si el décimo no tiene participaciones ni invitaciones pendientes, navega al detalle abriendo automáticamente el modal de nueva participación (`openCreateShare: true`); si ya tiene participaciones, navega con `selectShareToShare: true` y dispara un toast flotante dentro del detalle (*"Selecciona una participación para compartir"* · *"Pulsa sobre cualquiera de las participaciones de la lista para ver su enlace o código."*).
  - **Botón `Comprobar sorteo`:** Situado en la esquina inferior izquierda (con `e.stopPropagation()`). Si la fecha del sorteo es futura (`draw_date > hoy`), muestra un aviso claro sin invocar red; si ya se celebró (`draw_date <= hoy`), ejecuta la Edge Function `check-prizes`, actualiza el estado del décimo y notifica el resultado en un toast. Si fallan la API de El País y la fuente de respaldo, el toast indica que se abra el décimo: en el detalle, la tarjeta de comprobación muestra **«Resultados no disponibles»** con botones **Comprobar en RTVE** y, en Navidad, **Comprobar en El Mundo** (con el número rellenado). Los resultados del respaldo se etiquetan como *RTVE (fuente de respaldo, provisional)*. Si un sorteo del histórico no tuviera la lista de la pedrea, la tarjeta avisaría de que el resultado no la incluye (hoy la tienen todos).
  - **Botón `Marcar cobrado` / `Cobrado` (depositario, décimos premiados):** Pide confirmación mostrando el importe de su parte (*«Marcar premio como cobrado»* / *«Desmarcar cobro»*) y ejecuta la RPC `set_owner_prize_collected`, que queda registrada en la auditoría. El importe **«Has ganado»** usa el reparto exacto en céntimos (el depositario absorbe el redondeo).
1. **Botón Flotante `Añadir` (Escáner Unificado):**
   - Botón flotante en Oro Cava (`#C5A880`) situado encima de `BottomNav` que abre instantáneamente la cámara trasera mediante [`BarcodeScannerModal.tsx`](../src/components/tickets/BarcodeScannerModal.tsx) (cargado bajo demanda por `LazyBarcodeScannerModal.tsx`; si aún no está descargado se ve «Abriendo cámara…» y, sin conexión, un aviso para reintentar).
   - Dentro del visor de cámara unificado (también invocado desde *"Escanear Código"* en el formulario manual), se muestran los botones inferiores **"Entrada manual"** (abre [`TicketFormModal.tsx`](../src/components/tickets/TicketFormModal.tsx)) y, a su derecha y sin dorado (v1.29.0), **"Usar código"** (abre la invitación por código de 6 dígitos).
     - **Formulario `Añadir décimo manual` (v1.20.0):** sin subtítulo y con el botón **`Guardar`**. Incluye el selector **«Décimos de este número»** (botones − / +, de 1 a 10; desde v1.21.2 el selector va a la izquierda y el título y la explicación alineados a su derecha) con el texto *«Si tienes varios del mismo número, indícalo aquí (hasta 10).»*; con más de uno: *«Se guardan juntos: importe total X € y premio por N. No se puede cambiar después.»*. En el listado la tarjeta muestra *«Número · N décimos»*; el boleto realista, *«N × 20 €»* y *«N DÉCIMOS»*; la tarjeta de premio, *«N décimos × X € por décimo»*; la certificación y el PDF hablan de *«los N décimos del nº X»*.
     - **Enrutamiento, Visor Estándar, Captura Completa del Visor y Autocompletado Inteligente:** El visor de cámara utiliza la configuración estándar (`facingMode: 'environment'`, `min-h-[300px]`) con texto guía exterior (*"Apunta al código de barras o QR"*, y botón inferior **`Entrada manual`**. Desde la v1.18.0 usa la cámara trasera principal (no la ultra gran angular), autoenfoque continuo, zoom inicial 1.5x y, si el móvil lo admite, botones discretos bajo el marco para el zoom (**`1x` / `1.5x` / `2x`**) y la **linterna**; el marco del décimo es más apaisado (2:1)) y una única guía centrada con línea láser de barrido para lectura rápida sin zoom excesivo. Si el usuario enfoca un décimo físico de SELAE, el parser descompone la estructura canónica `1 + 3 + 1 + 2 + 3 + 6 + 4` (juego `5`, sorteo `102` Navidad / `002` El Niño, año `2020 + d`, fracción, serie, número de 5 cifras y control), captura automáticamente el área completa visible del `<video>` (`computeViewfinderCropRect`, ancho máx. 1280 px, `SHA-256`) antes de liberar la cámara, y autoselecciona el **Tipo de Sorteo**, la **Fecha del Sorteo**, número, serie, fracción y precio oficial fijo (`20,00 €`), abriendo [`TicketFormModal.tsx`](../src/components/tickets/TicketFormModal.tsx) en la pestaña `'manual'` con el banner verde esmeralda: *"Código leído correctamente — Verifica los datos antes de guardar"*. Al guardar con `create_ticket`, sube de forma no bloqueante la fotografía al bucket privado `ticket-certifications`. Si por el contrario el usuario enfoca un código QR de invitación o participación, el escáner lo detecta de forma inteligente y abre directamente [`InviteClaimModal.tsx`](../src/components/tickets/InviteClaimModal.tsx) con el código precargado y verificado.
     - **Tolerancia, Proximidad y Aviso Inline:** Si se lee un código desconocido, se muestra un aviso visual en la parte superior del visor sin interrumpir la cámara ni cerrar el modal, permitiendo corregir el encuadre. Además, si transcurren **4,5 segundos** con la cámara activa sin detectar ningún código, muestra un aviso guía no intrusivo (*"Acerca el móvil al código de barras del décimo dentro del recuadro y asegúrate de tener buena luz."*).
     - **Recuperación Automática de Segundo Plano (`visibilitychange`):** Al cambiar de aplicación o apagar la pantalla, la cámara libera limpiamente sus pistas para evitar el bloqueo del hardware en Android. Al regresar a la PWA, tras 350 ms de estabilización, el escáner se reactiva automáticamente. Cuenta con hasta 2 reintentos silenciosos ante errores transitorios y oculta el fotograma congelado en caso de requerir intervención del usuario.
   - **Normalización Automática y Precio Fijo (`TicketFormModal.tsx`):** Los campos numéricos (`Número`, `Serie`, `Fracción`) usan teclado numérico, selección automática al enfocar y relleno automático con ceros a la izquierda (`05234`, `065`, `07`), manteniendo el precio oficial fijo bloqueado en **`20,00 €`** (*"Importe oficial fijo por décimo"*).
   - **Sin pantalla intermedia (v1.19.0):** al guardar con `create_ticket` se cierra el alta, se recarga el listado y se muestra un aviso breve de 3 s (`TICKET_CREATED_TOAST_MS`) *«Décimo NNNNN añadido»* (`buildTicketCreatedToast`). Se eliminó el antiguo diálogo «Décimo añadido».
2. **Botón «Usar código» (o QR / enlace):**
   - Abre [`InviteClaimModal.tsx`](../src/components/tickets/InviteClaimModal.tsx) o [`InvitePage.tsx`](../src/pages/InvitePage.tsx) si se accede por enlace web `/invite/:id`.
   - Permite introducir el **`Código de invitación (6 dígitos)`** (con aclaración expresa de que no es el número del décimo) o escanear el código QR recibido.
   - **Modal «Invitación» (v1.29.0):** cabecera «Invitación» con icono de acuerdo (sin subtítulo); tarjeta con el nombre del sorteo y debajo la píldora verde **«Participación del X%»**, **`Décimo Nº XXXXX`** (una sola vez), «Compartido por», **«Importe participación: X € (de Y €)»** calculado sobre el importe total del décimo (también con varios décimos del mismo número), fecha del sorteo y **`Ref. invitación: XXXXXX`**. Dos botones en fila:
     - **«Rechazar»** (izquierda, neutro con texto rojo): la primera pulsación lo cambia a *«¿Seguro? Pulsa otra vez»*; la segunda ejecuta `rejectInvite` (`reject_pending_invite`).
     - **«Aceptar»** (derecha, Oro Cava; *«Aceptando...»* mientras se procesa): ejecuta `claimInvite` (`accept_pending_invite`). El aviso posterior dice *«¡Participación del X% aceptada!»*.
   - **Apertura Directa del Décimo y Retorno Garantizado a `Participaciones`:**
     - Al pulsar *"Aceptar y ver mi participación"*, los botones se deshabilitan inmediatamente para evitar dobles pulsaciones y el botón muestra *"Aceptando participación..."*.
     - Al confirmar con éxito:
       1. Cierra de forma inmediata el modal (`onClose()`).
       2. Sustituye la entrada actual en el historial del navegador (`/invite/:id` o `/`) por `/?tab=participaciones` (`replace: true`).
       3. Navega inmediatamente a la ficha del décimo reclamado (`/billetes/:id`) transmitiendo `state: { fromTab: 'participaciones', claimMessage: '¡Participación del X% reclamada correctamente!' }`.
       4. En el detalle del décimo, se muestra un banner superior esmeralda con el mensaje de confirmación, y si el usuario retrocede (con el botón Volver o el botón Atrás de Android), aterriza directamente en la pestaña **Participaciones** (`/?tab=participaciones`), donde el billete reclamado figura de inmediato en su lista activa.

---

## 4. Detalle del Décimo y Gestión de Cuotas

- **Página Principal:** [`src/pages/TicketDetailPage.tsx`](../src/pages/TicketDetailPage.tsx)
- **Cuadro de Propiedad:** [`src/components/tickets/OwnershipBreakdownCard.tsx`](../src/components/tickets/OwnershipBreakdownCard.tsx)
- **Línea Temporal de Auditoría:** [`src/components/tickets/TicketAuditTimeline.tsx`](../src/components/tickets/TicketAuditTimeline.tsx)
- **Boleto Realista:** [`src/components/tickets/RealisticTicketCard.tsx`](../src/components/tickets/RealisticTicketCard.tsx)
- **Comprobación de Premios:** [`src/components/tickets/PrizeCheckCard.tsx`](../src/components/tickets/PrizeCheckCard.tsx)
- **Reparto y Participaciones:** [`src/components/tickets/CreateParticipationSheet.tsx`](../src/components/tickets/CreateParticipationSheet.tsx)
- **Modal de Compartición (QR / Link / WhatsApp):** [`src/components/tickets/ShareInviteModal.tsx`](../src/components/tickets/ShareInviteModal.tsx)
- **Certificación Legal y Firma:** [`src/components/tickets/LegalCertificationTab.tsx`](../src/components/tickets/LegalCertificationTab.tsx), [`src/components/tickets/HandwrittenSignatureTab.tsx`](../src/components/tickets/HandwrittenSignatureTab.tsx), [`src/components/tickets/CertificateSignModal.tsx`](../src/components/tickets/CertificateSignModal.tsx)

### Estructura Vertical y Jerarquía de Contenidos:
1. **Cabecera Superior Fija:** Botón ergonómico de retroceso contextual (`<-`, área táctil accesible `>= 44×44 px` con `aria-label="Volver atrás"`), título **`Detalles: XXXXX`** (5 dígitos con `padStart(5, '0')`, sin subtítulo inferior) e insignia de estado (`VALIDADO` / `PENDIENTE` / `¡PREMIADO!`).
2. **Bloque Principal de 3 Pestañas (`Reparto`, `Certificación Legal` e `Historial`):**
   - Selector de pestañas simétrico (`grid-cols-3`, altura táctil `>= 44 px`) con sincronización en URL (`?tab=propiedad`, `?tab=certification` / `certificacion`, `?tab=historial`):
     - **`Reparto (N)`**: orden vertical estricto con **1º** lista de participaciones en orden determinista por creación (el escudo `ShieldCheck` junto a `ACEPTADA` solo aparece si ese propietario o partícipe ha firmado, de forma manuscrita o con certificado, v1.21.1; tarjeta del propietario con trigger oculto de 5 pulsaciones + tarjetas de cotitulares e invitaciones pendientes con alias editable inline sin borrar el placeholder por defecto, botón **`Compartir`** a todo el ancho sin borrado individual y píldora **`ENVIADA`**), **2º** botón **`Cancelar todas las pendientes`** justo debajo de las participaciones, **3º** gráfico Donut SVG y **4º** botón **`Crear participaciones`** abajo del todo (abriendo siempre en **Partes iguales**). Además en `ShareInviteModal`, el QR y el código de 6 dígitos son mutuamente excluyentes (**`Mostrar código`** / **`Mostrar QR`**).
     - **Sincronización en Tiempo Real de Participaciones Reclamadas (`shareRealtimeHelper.ts`):** Suscripción Supabase Realtime (`postgres_changes` sobre `ownership_shares`, `pending_invites`, `audit_events` y `tickets` con `REPLICA IDENTITY FULL`), recarga automática al volver a primer plano (`visibilitychange`) y al cerrar el modal QR, sondeo ligero de respaldo cada `4000 ms` mientras el modal QR esté abierto en `PENDIENTE`, autocierre del modal al reclamarse la invitación y toast flotante (*«¡[Nombre] ha reclamado su participación del X %!»*).
     - **`Certificación Legal`** (adaptada a `Certificación` en pantallas estrechas `< sm`): incluye punto indicador cuando existe firma digital o manuscrita registrada. Desde la v1.19.0 se ordena en **Foto del décimo**, **Certificar** (firma manuscrita o certificado digital), el cuadro `PARTÍCIPES Y FIRMAS (N)` (con nombres resueltos mediante `getShareDisplayName`) y la descarga del Documento Legal PDF Unificado.
     - **`Historial (N)`**: línea cronológica inmutable (`TicketAuditTimeline`) que unifica cronológicamente tanto las mutaciones del décimo (`audit_events`) como todos los eventos legales de `ticket_legal_events`.
3. **Tarjeta de Premio Oficial (condicional en `Reparto`):** Si el décimo tiene premio (`prize_amount_cents > 0`), muestra la tarjeta esmeralda de resultado, desglose proporcional y confirmación de cobro (sin botón de comprobación manual, ya unificado en el listado).
4. **Panel Diagnóstico de Simulación (en `Reparto`):** Panel desplegable (oculto, accesible para el propietario con 5 toques consecutivos sobre la **tarjeta del propietario** en `Reparto`) para simular premios y restablecer estados de prueba.
5. **Salvaguarda de Cotitulares y Notas Privadas (exclusivos de `Reparto`):** Aviso de protección cuando existen participaciones aceptadas y tarjeta **`Mis notas privadas`** al final de la pestaña `Reparto`.

### Módulos Integrados en el Detalle:

#### A) Tarjeta de Décimo Realista (`<RealisticTicketCard />`)
- Representación visual del décimo con diseño fiel al papel oficial de SELAE, textura guilloché de seguridad, código de barras simulado, fecha del sorteo, precio e insignia de custodia legal asignada al propietario.
- **Sello Digital Interactivo (`SIN FIRMAR` / `FIRMADO`):** Cuando el décimo cuenta con certificación digital activa o firma manuscrita del depositario, el recuadro izquierdo cambia a acabado destacado verde/dorado con icono de escudo verificado (`ShieldCheck`) y texto **`FIRMADO`** (`CUSTODIA CERTIFICADA · MD-...` o `ACUERDO MANUSCRITO`); en caso contrario muestra **`SIN FIRMAR · SELLO DIGITAL`**. Al pulsarlo, abre directamente la pestaña **Certificación Legal** (`?tab=certification`) y realiza scroll suave hacia la cabecera de pestañas.
- **Mecanismo de Fallback Anti-Imagen Rota:** Integra un listener reactivo `onError` que, ante cualquier fallo de carga o ausencia de imagen de plantilla externa (`template_image_url`), conmuta de forma automática e inmediata al motor vectorial completo (filigrana guilloché, capilla artística con sello digital `MisDecimos`, número matricial y código GS1-128), evitando iconos de imagen rota en el navegador.

#### B) Tarjeta Condicional de Premio (`<PrizeCheckCard />`)
- **Escrutinio desde el Listado Principal:** La comprobación oficial del sorteo (incluyendo la validación previa al inicio del sorteo en horario `Europe/Madrid` y la consulta a la Edge Function `check-prizes` con motor histórico (Navidad 2020–2025, El Niño 2020–2026) y fuente de respaldo) se lanza desde el botón **`Comprobar sorteo`** en la tarjeta del listado principal (`TicketsPage.tsx` / `TicketListItemCard.tsx`).
- **Renderizado Condicional en Detalle (`ticket.prize_amount_cents > 0`):** En `TicketDetailPage.tsx`, `<PrizeCheckCard />` se muestra únicamente cuando el décimo ya tiene un premio registrado (`prize_amount_cents > 0`, con `hideCheckButton={true}`), ocultándose en décimos pendientes o sin premio.
- **Desglose por Cuota y Cálculo Fiscal (Ley 16/2012):** Muestra el premio total del décimo, el reparto proporcional correspondiente a la participación del usuario (`userShare`) y el cálculo fiscal automático con exención de los primeros 40.000 € y retención del 20 % de IRPF sobre el exceso para obtener el importe neto.
- **Confirmación de Cobro:** Permite al cotitular confirmar la recepción de su premio en estado `VALIDADO` y al propietario marcar o desmarcar el cobro de su parte (con diálogo de confirmación y registro en auditoría vía `set_owner_prize_collected`) hasta alcanzar el estado `LIQUIDADO`.
- **Importes exactos:** El importe de cada persona usa el reparto en céntimos que cuadra con el total (partícipes a la baja, depositario absorbe el resto).

#### B.1) Panel Diagnóstico: Modo Prueba de Premio (Simulación de Custodio)
- **Activación Segura:** Visible exclusivamente para el custodio propietario (`isOwner === true`) en entornos de desarrollo (`import.meta.env.DEV`) o al tocar 5 veces consecutivas (con reinicio tras 2,5 s) sobre el recuadro **`NÚMERO / SERIE / FRACCIÓN`** en el décimo realista (`onNumberBoxClick`).
- **Botón "Simular premio (1.000 €)":** Invoca la Edge Function `check-prizes` con `simulatedPrizePerDecimo: 1000`. Ejecuta la tubería oficial transaccional de escrutinio (`record_ticket_prize_check`), distribuyendo el premio en céntimos y euros entre todas las cuotas en estado `ACEPTADA`, registrando el evento de auditoría `PREMIO_REGISTRADO` con `shares_breakdown` y despachando alertas Web Push nativas a los cotitulares, marcadas como «🧪 Simulación:» para que no se confundan con un premio real (también la solicitud y el recordatorio de cobro). Mientras el premio sea simulado, la tarjeta del resultado se titula «Resultado simulado · Prueba».
- **Botón "Restablecer décimo":** Invoca la Edge Function `check-prizes` con `resetSimulation: true` ejecutando `reset_ticket_prize_simulation`, que restablece atómicamente el décimo a 0,00 € y estado `PENDIENTE`, resetea confirmaciones de cobro y añade el evento de auditoría `SIMULACION_PREMIO_RESTABLECIDA`.

#### C) Cuadro de Propiedad y Gráfico Donut SVG (`<OwnershipBreakdownCard />`)
- **Gráfico Donut SVG Sólido de Alta Precisión:** Anillo continuo mediante `<circle>` SVG (`viewBox="0 0 160 160"`, centro `(80, 80)`, radio `r = 62`, grosor `15` y `strokeLinecap="butt"` rotado `-90°`), con círculo base completo en gris `#E5E7EB` y arcos sólidos continuos por cada categoría `> 0` con desplazamiento acumulado (`strokeDashoffset`) sin solapamientos: verde `#2E6146` para Propietario, azul `#2563EB` para Cotitulares y naranja `#D97706` para Pendientes/Sin asignar, con transiciones fluidas animadas (`transition-all duration-500 ease-out`). En el centro certifica el porcentaje total distribuido (Principio Cero Huérfanos).
- **Lista de Cotitulares:** Nombre, avatar, porcentaje exacto, importe jugado y estado de cuota (`ACEPTADA`). Al registrarse un premio (`prize_amount_cents > 0`), muestra para el propietario y cada cotitular su importe proporcional en euros con estado de cobro (`COBRADO`, `CUSTODIO` o `PENDIENTE DE COBRO`).
  - **Menú Contextual Flotante (`...` vía `createPortal`):**
    - Renderizado sobre `document.body` (`position: fixed`, `z-50`, con capa trasera `fixed inset-0 z-40` y flip automático hacia arriba cerca del borde inferior) para evitar cualquier recorte por `overflow-hidden` de la tarjeta del partícipe.
    - **En décimos premiados (`prize_amount_cents > 0`):** Para cada cotitular que figure como `PENDIENTE DE COBRO`, el propietario cuenta con el menú de tres puntos con la acción **"Solicitar confirmación de cobro"** (o *"Reenviar solicitud de cobro"* si ya se emitió). Al accionarlo, invoca `request_prize_payout_confirmation`, despacha una notificación Push al participante y muestra el banner en ámbar: *"Solicitud de confirmación de cobro enviada. Esperando respuesta del participante."*
  - **Confirmación Directa del Cotitular:** Cuando un cotitular autenticado consulta un décimo premiado con cobro pendiente, visualiza de forma destacada dentro de su tarjeta el botón verde **"Confirmar cobro recibido (X,XX €)"**. Al pulsarlo, ejecuta `confirm_prize_payout_received`, actualizando la cuota a `COBRO CONFIRMADO`, notificando al custodio y liquidando automáticamente el billete si todos han confirmado.
- **Participaciones Renunciadas:** Si un participante renunció a su cuota, se lista de forma transparente al final con opacidad reducida, indicando `0%`, `0,00 €` y la nota *"Renuncia formal registrada en auditoría"*, certificando la trazabilidad jurídica completa.
- **Invitaciones Pendientes (Privacidad Exclusiva del Propietario):**
  - **Renderizado Condicional Estricto (`isOwner === true`):** El listado de tarjetas amarillas de invitaciones pendientes, los códigos PIN de 6 dígitos, los botones *"Ver QR / Compartir"*, *"Eliminar"* y *"Cancelar todas las pendientes"* solo se muestran si el usuario es el propietario del décimo.
  - **Vista Neutra para Participantes (`!isOwner`):** En el gráfico Donut y su leyenda, cualquier cuota pendiente o aún no aceptada se visualiza como un porcentaje agregado neutro (*"Sin asignar / Pendiente (X%)"*) sin mostrar nombres, códigos PIN ni enlaces de invitaciones.
- **Crear Participación y Eliminación de Décimo:** El botón **`Repartir mi X %`** (con el porcentaje que conserva el propietario) permanece disponible tanto en `PENDIENTE` como en `VALIDADO` mientras el propietario conserve cuota libre. Asimismo, la eliminación del décimo (vía swipe o en archivados) valida mediante `getTicketDeletionBlockReason()` y muestra mensajes claros y específicos según la causa exacta de bloqueo:
  - **No propietario:** *"Solo el propietario del décimo puede eliminarlo."*
  - **Con participaciones aceptadas:** *"No puedes eliminar este décimo porque tiene 1 participación aceptada. Para eliminarlo, el partícipe debe renunciar antes a su participación."* (o su plural correspondiente para `N` participaciones).
  - **Sorteo liquidado:** *"No puedes eliminar este décimo porque el sorteo ya está liquidado."*
- **Flujo Bilateral de Renuncia de Participaciones (Gesto Swipe Izquierdo):**
  - El custodio puede deslizar hacia la izquierda la tarjeta de cualquier participante aceptado en estado `PENDIENTE` (identificada con un filo derecho de `3px` en Rojo Coral `#D04848`) para revelar **`Solicitar renuncia`**.
  - El participante recibe una alerta y puede *"Aceptar y devolver"* (reintegrando el porcentaje al propietario) o *"Rechazar"*. Si su participación está firmada con certificado digital, **`Aceptar y devolver`** (en Reparto o en Alertas) explica que hay que firmar la renuncia (**`Firmar renuncia`**) y abre la firma electrónica en Certificación (v1.21.1).
- **Renuncia Voluntaria Directa del Participante (Gesto Swipe Izquierdo):**
  - En la tarjeta de participación del propio usuario autenticado (`share.user_id === user.id`), mientras el décimo no esté liquidado ni premiado pendiente de cobro, el filo derecho de `3px` en Rojo Coral (`#D04848`) indica que puede deslizarse hacia la izquierda para revelar **`Renunciar`**.
  - Al pulsarla, abre un diálogo de confirmación (`z-50` sobre `BottomNav` con integración `useModalBackHandler`) indicando el porcentaje y su importe exacto en euros. Al confirmar, ejecuta la función transaccional `renounce_own_participation`, reintegrando el porcentaje íntegro al propietario, registrando la auditoría y notificando al custodio.
- **Redirección Inmediata y Blindaje de Historial tras Renunciar:**
  - Tanto al renunciar voluntariamente como al aceptar una solicitud de renuncia del custodio, la aplicación no permanece en la ficha del décimo:
    - Redirige inmediatamente a la pestaña **Participaciones** (`/?tab=participaciones`) sustituyendo la entrada actual del historial (`replace: true`).
    - Muestra un toast informativo en color esmeralda: *"Has renunciado a la participación. El décimo se ha retirado de tus participaciones."*.
    - Al usar el botón Atrás de Android o del navegador, no se reabre el billete renunciado.
- **Protección de Entrada Directa a Décimos Renunciados:**
  - Si un usuario intenta acceder a `/billetes/:id` (por ejemplo, desde una notificación previa o historial antiguo) para un décimo donde ya no es propietario ni tiene participación activa (por haber renunciado), `TicketDetailPage` intercepta la carga, muestra el toast *"Ya no tienes acceso a este décimo porque renunciaste a tu participación."* y redirige de inmediato a `/?tab=participaciones` (`replace: true`).

#### D) Reparto de Participaciones (`<CreateParticipationSheet />`)
- **Arquitectura Móvil Flex con Scroll Interno y Pie Fijo:**
  - Contenedor con altura dinámica `max-h-[88dvh]` y capa `z-50` que cubre por completo tanto la cabecera como la barra de navegación inferior (`BottomNav`).
  - **Cabecera fija (`shrink-0`):** Muestra el título *"Nueva Participación"*, el porcentaje disponible en tiempo real y el botón de cierre (`X`).
  - **Desglose exacto del reparto (v1.29.0):** una línea por persona: «Tú: X%» si te incluyes y «Participación: X%» (o «Participación 1/2/…: X%» si hay varias), en lugar de una única línea con todas.
  - **Cuerpo con scroll (`flex-1 overflow-y-auto overscroll-contain`):** Contiene el selector de modo, stepper de partes o slider de porcentaje, e información matemática sin desbordar la pantalla en navegadores móviles (Chrome/Safari).
  - **Pie fijo de acción (`shrink-0` con `env(safe-area-inset-bottom)`):** Botón verde de confirmación siempre accesible y anclado en la parte inferior sobre la zona segura de dispositivos iOS y Android.
- Permite crear nuevas participaciones antes del sorteo con selector de pestañas reordenado:
  - **Pestaña por defecto:** Abre automáticamente en **"Partes iguales"** (primera pestaña, izquierda) cuando el custodio conserva el 100% de la cuota y no existen participaciones previas; si ya existen participaciones parciales, selecciona automáticamente **"Porcentaje manual"** (segunda pestaña, derecha) con un valor predeterminado del 20% (o el máximo disponible).
  - **Reparto a Partes Iguales:** Entre N personas (ej. 2, 3, 4, 5 cotitulares), aplicando el algoritmo de absorción de redondeo en el custodio para garantizar suma exacta del 100,00%. Genera una bolsa de invitaciones pendientes con un código único de 6 dígitos y enlace para cada cotitular.
  - **Textos de Partes iguales (v1.19.0):** interruptor **«¿Te incluye?»** activado por defecto (al reabrir la hoja vuelve a activarse). Si se desactiva aparece *«Se crearán N participaciones para otras personas y tú no recibirás parte del premio.»*. El desglose muestra **«Tú: X%»** (0% si no te incluye) y **«N Participación/Participaciones de: X% cada una»** (`computeEqualSplitPreview`), con el aviso *«Las invitaciones pendientes previas se cancelarán.»*; el botón es **`Crear participaciones`**. Colores de la paleta de la app (modo claro y oscuro) y tipografía normal con cifras tabulares, sin `font-mono`. **Porcentaje manual** no cambia.
  - **Reparto Manual:** Especificando porcentaje (%) o importe en euros (€), con preconfiguración al 20%.
  - **Por décimos (v1.20.0):** si el registro agrupa varios décimos del mismo número, *Porcentaje manual* muestra la fila **«Por décimos»** con botones **«1 décimo»**, **«2 décimos»**… (solo los que caben en el porcentaje disponible) y junto al porcentaje la equivalencia (*«equivale a 1 décimo (20,00 €)»*). La participación se guarda como porcentaje del conjunto (p. ej. 1 de 3 décimos = 33,33 %).
- Al guardar, abre [`ShareInviteModal.tsx`](../src/components/tickets/ShareInviteModal.tsx), que genera:
  - Enlace web directo `https://www.misdecimos.es/invite/<token>`
  - Código numérico de 6 dígitos (`short_code`)
  - Código QR dinámico generado con `qrcode.react`
  - Botón directo para compartir el mensaje oficial por **WhatsApp** y Web Share API:
    - Centralizado en `src/lib/shareHelper.ts` (`buildWhatsAppShareMessage` y `buildWhatsAppShareUrl`); desde la v1.29.0 el mensaje lleva solo el enlace (*«👉 Acepta tu participación al instante aquí: …»*), sin el código de 6 dígitos. Usa secuencias Unicode seguras (`\u{1F3AB}`, `\u{1F449}`) para evitar caracteres corruptos (`\uFFFD`) en vistas previas y codificación URI.
    - Mecanismo de respaldo (fallback) para WhatsApp Escritorio (macOS/Windows): al pulsar "Enviar por WhatsApp", el mensaje completo se copia automáticamente al portapapeles y se muestra un banner contextual indicando que el usuario puede usar *Pegar (Cmd+V / Ctrl+V)* en caso de que el cliente de escritorio descarte el cuerpo y solo pegue la URL.

#### E) Auditoría del Décimo (`<TicketAuditTimeline />`)
- Historial inmutable y cronológico de todas las mutaciones producidas sobre el décimo (`audit_events`): creación, escaneos, cesión de porcentajes, invitaciones reclamadas, renuncias solicitadas/aceptadas y confirmaciones de cobro de premios.
- Unifica cronológicamente todos los eventos de `ticket_legal_events` (`CUSTODY_CERTIFIED`, `HANDWRITTEN_CUSTODY_SIGNED`, `PARTICIPATION_ACCEPTED`, `PARTICIPATION_SIGNED`, `HANDWRITTEN_PARTICIPATION_SIGNED`, `PARTICIPATION_RENOUNCED`, `HANDWRITTEN_PARTICIPATION_RENOUNCED`) mostrando icono, método (`AutoFirma`, `.p12 / .pfx`, `Firma manuscrita`), código de verificación y número de serie del certificado.

#### F) Acuerdo (antes «Certificación Legal»), Firma Electrónica y PDF Unificado
- **Nombres desde la v1.27.0:** la pestaña se llama **`Acuerdo`**, la sección «Certificar» es **`Firma de acuerdo`** (modal «Firmar el acuerdo»), la firma manuscrita es **`Firma táctil`** (sin la línea «Acuerdo privado: se recomienda certificado digital»), el botón del PDF es **`Descargar documento del acuerdo (PDF)`** y la lista «Firmas» muestra solo el nombre del propietario (sin «Propietario ·»); las participaciones renunciadas aparecen como **`Rechazada`**. Debajo del botón del PDF se muestra el aviso breve de no responsabilidad. La foto ya no se precarga desde el escáner en los décimos nuevos y la tarjeta «Foto del décimo» no lleva subtítulo. En el resto de esta sección, «Certificar», «Firma manuscrita» y «Documento Legal» se refieren a estos nombres nuevos.
- **Archivos Implicados:** [`src/components/tickets/LegalCertificationTab.tsx`](../src/components/tickets/LegalCertificationTab.tsx), [`src/components/tickets/HandwrittenSignatureTab.tsx`](../src/components/tickets/HandwrittenSignatureTab.tsx), [`src/components/tickets/CertificateSignModal.tsx`](../src/components/tickets/CertificateSignModal.tsx), [`src/components/tickets/SignaturePadCanvas.tsx`](../src/components/tickets/SignaturePadCanvas.tsx), [`src/lib/digitalSignature.ts`](../src/lib/digitalSignature.ts), [`src/lib/legalCustody.ts`](../src/lib/legalCustody.ts), [`src/lib/handwrittenCustody.ts`](../src/lib/handwrittenCustody.ts), [`src/lib/legalPdfGenerator.ts`](../src/lib/legalPdfGenerator.ts) y la Edge Function [`supabase/functions/autofirma-relay/index.ts`](../supabase/functions/autofirma-relay/index.ts).
- **Sección 1 — Foto del décimo (v1.19.0):** primera tarjeta de la pestaña. Captura o adjunto único del anverso (o precarga automática del fotograma del escáner) con huella `SHA-256` calculada en cliente (no se muestra en la cabecera desde v1.21.1; figura en el PDF). Solo el propietario la sube (**`Adjuntar o capturar foto`**, mín. 44 px, `aria-label` con el anverso y el número) y la sustituye con **`Repetir foto`** / **`Elegir otro archivo`** mientras no haya certificado digital (`canReplaceCertificationPhoto`). El partícipe la ve en cuanto existe y, si no, lee *«El propietario aún no ha subido la foto del décimo.»*. Pulsar la foto la abre a pantalla completa.
- **Sección 2 — Certificar (v1.19.0):** se actualiza en tiempo real cuando cualquiera firma (v1.21.2). Tarjeta única con la píldora **`Opcional`** (o **`Firmado por ti`**) que sustituye a los antiguos acordeones «Certificado Digital» y «Firma Manuscrita».
  - **Declaración común** (`certificationTexts.ts`): propietario *«Declaro bajo mi responsabilidad tener en propiedad el décimo nº NNNNN (Sorteo, fecha) y haber compartido las participaciones registradas en Mis Décimos.»*; partícipe *«Confirmo mi participación del X% sobre el décimo nº NNNNN (Sorteo, fecha), compartida por su propietario en Mis Décimos.»*. Es la misma frase del modal de firma digital (título **«Certificar el décimo»**) y del recuadro **«Al firmar declaras»** de la firma manuscrita. En la tarjeta Certificar solo se muestra cuando el usuario ya ha firmado de algún modo (v1.21.2).
  - **Dos botones (`evaluateCertifyActions`, desde v1.21.2 `Certificado digital` a la izquierda y `Firma manuscrita` a la derecha):** **`Firma manuscrita`** (abre el formulario de firma táctil debajo, con la línea *«Acuerdo privado: se recomienda certificado digital»* bajo el botón) y **`Certificado digital`** (abre `CertificateSignModal`: custodia para el propietario, `PARTICIPATION_SIGNED` para el partícipe). Cada botón desaparece cuando el usuario ya firmó con ese método. Ambos exigen la foto: sin ella se ven deshabilitados con un aviso dorado que lo explica (*«Añade la foto del décimo en la sección superior para habilitar la firma.»* con enlace **`Añadir foto`**, o *«La firma se habilitará cuando el propietario suba la foto del décimo.»*).
  - **Partícipe:** hasta que el propietario firme (con cualquiera de los dos métodos) ve *«Podrás firmar tu participación cuando el propietario haya firmado el décimo.»* y el botón **`Solicitar que el propietario lo firme`** (`request_custody_signature`, sin duplicar solicitudes sin leer; queda en **`Solicitud enviada al propietario`**). Después ve los dos botones de firma.
  - **Certificado digital registrado:** nombre y NIF del certificado, emisor, número de serie, huella del anverso, código `MD-…` bajo el título y estado **`Bloqueado` / `Editable`** (`evaluateCertifiedTicketLock`).
  - **Firma manuscrita (`HandwrittenSignatureTab`, prop `showForm`):** formulario **«Firma manuscrita del propietario»** o **«Firma manuscrita de tu participación (X%)»**, con DNI/NIE validado (`validateHandwrittenForm`), sin teléfono, recuadro **«Al firmar declaras»** con la declaración común (sin casilla desde v1.21.2: firmar expresa el consentimiento, como con certificado) y lienzo `SignaturePadCanvas`. Si el usuario ya firmó con certificado digital, nombre y DNI/NIE se autorrellenan y bloquean (`resolveLockedCertificateIdentity`).
  - **Notificación automática a partícipes:** cuando el propietario firma (certificado `CUSTODY_CERTIFIED` o manuscrita `HANDWRITTEN_CUSTODY_SIGNED`), `notify_custody_signed` avisa en la app y por Web Push a los partícipes activos.
  - **Inmutabilidad de los datos del décimo:** la app no permite editar un décimo ya registrado (número, serie, fracción, sorteo o precio); el servidor rechaza cualquier cambio directo de esos datos y del importe del premio.
- **`Firmas (N)` y Blindaje de Renuncias (v1.21.0):** dentro de *Certificar*, encima del botón del PDF, una sola lista sustituye a *«Firmas manuscritas registradas»* y *«Partícipes y Firmas»* (`buildSignatureRows`, `src/lib/signatureRows.ts`). Primera fila **«Propietario · nombre (X%)»** y después las participaciones (aceptadas, renunciadas y pendientes) y las invitaciones (**`Pendiente`** / **`Enviada`**). Cada fila muestra nombre y porcentaje, la identidad firmante (nombre · DNI/NIF; la del certificado tiene precedencia) o el estado (*«Aceptada · sin firmar»*, *«Participación renunciada»*…), las etiquetas **`Manuscrita`** y **`Certificado`**, la píldora **`Firmado`/`Firmada`**, **`Aceptada`**, **`Sin firmar`** o **`Renunciada`**, y a la derecha la miniatura del trazo manuscrito, que al pulsarla se ve en grande (se cierra con Atrás).
  - Incluye botón circular de actualización manual (`RefreshCw`), recarga automática al entrar en la pestaña `Certificación Legal`, exclusión de participaciones `CANCELADA`/`RECHAZADA`, visualización del nombre completo del Certificado Digital junto al alias de la app y aislamiento estricto por `participation_id` activo (`hasActiveDigitalParticipationSignature`), sin heredar firmas de participaciones anteriores renunciadas.
  - La renuncia sigue fuera de «Certificar» (v1.19.0): el partícipe con participación aceptada ve en este cuadro **`Renunciar a participación`**, o **`Renunciar con certificado digital`** (rojo) si firmó con certificado. Se exige firma electrónica para renunciar a participaciones firmadas digitalmente desde `Certificación Legal`, `Reparto`, `Notificaciones` y mediante trigger `BEFORE UPDATE` en Supabase (`trg_guard_signed_participation_renounce`).
- **Documento Legal PDF Unificado (`generateLegalCustodyPdf`):**
  - Unifica toda la exportación en un único botón **`Descargar Documento Legal (PDF)`**, disponible siempre que exista al menos una firma (Certificado Digital o Firma Manuscrita).
  - Estructura en 4 secciones compatibles con WinAnsi (sin caracteres `?`):
    1. **`1. IDENTIFICACION DEL DECIMO Y PRUEBA GRAFICA`**: metadatos del décimo, fotografía del anverso escalada (`scaleToFit`) y huella `SHA-256`.
    2. **`2. CERTIFICACION DIGITAL DEL DEPOSITARIO`** (o `2. CERTIFICACION DEL DEPOSITARIO` con aviso explícito de acuerdo privado si solo hay firma manuscrita), seguida desde la v1.19.0 de la *Declaración del propietario* con la frase común de «Certificar».
    3. **`3. CUADRO DE PARTICIPACIONES Y FIRMAS`**: lista participaciones activas (`ACTIVA`), invitaciones pendientes (`SIN RECLAMAR` / `Pendiente de reclamar`) y participaciones renunciadas (`RENUNCIADA`, `0%`), dando precedencia absoluta a la identidad del Certificado Digital (`resolveEffectiveSignerIdentity`) sobre formularios manuscritos previos.
    4. **`4. ANEXO CRONOLOGICO INMUTABLE DE EVENTOS Y RENUNCIAS`**: todos los eventos en español en estricto orden cronológico (`PARTICIPATION_ACCEPTED`, firmas digitales, firmas manuscritas y renuncias) con su huella `SHA-256` y las imágenes PNG de las firmas manuscritas incrustadas inline (`embedPng`) debajo de su evento correspondiente con paginación automática.

#### G) Notas Privadas por Usuario (`<TicketNotesCard />`)
- **Ubicación y Privacidad Estricta (`ticket_user_notes`):** Tarjeta en la parte inferior de `TicketDetailPage.tsx` visible para **todos** los usuarios con acceso al décimo (propietarios y partícipes), con título **`Mis notas privadas`** y badge **`Solo visible para ti`** (`Lock`). Cada usuario tiene su propio registro aislado por RLS (`user_id = auth.uid()`); ni el propietario ni el resto de partícipes pueden leer notas ajenas.
- **Edición en Cualquier Momento:** Cualquier usuario autenticado con acceso al décimo puede añadir, editar o borrar sus notas (`upsert` / `delete` por `(ticket_id, user_id)`, máximo `2000` caracteres, sanitizadas con `normalizeTicketNotes` preservando saltos de línea `\n`), incluso si el décimo ya está compartido o certificado.
- **Autoajuste y Contención:** `<textarea>` autoajustable en altura (`rows={2}`, `resize-none overflow-hidden`) con placeholders contextuales (`getPrivateNotesPlaceholder`) y lectura con `whitespace-pre-wrap break-words [overflow-wrap:anywhere]`.

---

## 5. Bandeja de Alertas y Notificaciones

- **Página:** [`src/pages/AlertsPage.tsx`](../src/pages/AlertsPage.tsx)
- **Backend:** Tabla `public.notifications` con suscripción Supabase Realtime y Web Push.

### Funcionalidad y Controles:
1. **Filtro de Estado:** Alternador entre *"Todas las alertas"* y *"Solo no leídas"*.
2. **Formato Temporal:** Estampas temporales formateadas en `HH:mm - DD/MM` (ej. `14:35 - 22/12`).
3. **Acciones Rápidas y Protección de Acceso en la Alerta:**
   - Si la alerta corresponde a una solicitud de renuncia de participación activa, ofrece directamente dos botones:
     - ✅ **Aceptar Renuncia:** Verifica primero si la participación activa está firmada con certificado digital (`hasActiveDigitalParticipationSignature`). Si lo está, bloquea la renuncia directa desde la alerta y redirige a `/billetes/:id?tab=certification` (`action: 'renounce'`) para exigir firma electrónica; en caso contrario ejecuta `respond_share_waiver(..., p_accept = true)`.
     - ❌ **Rechazar:** Ejecuta `respond_share_waiver(..., p_accept = false)`.
   - **Notificaciones de Solicitud de Firma y Certificación (`CUSTODY_SIGN_REQUEST` / `CUSTODY_CERTIFIED`):** Cuando un partícipe pulsa *«Solicitar que el propietario lo firme»*, el depositario recibe la alerta correspondiente; del mismo modo, cuando el depositario firma digital o manuscritamente la custodia, todos los partícipes activos (`ACEPTADA`) reciben la alerta en su bandeja y por Web Push con acceso directo a la pestaña `Certificación Legal` (`/billetes/:id?tab=certification`).
   - **Avisos de Comprobación de Premios (`PRIZE_WON` / `PRIZE_CHECKED`):** Al comprobar un décimo, partícipes aceptados, depositario y quien comprueba reciben *«¡Décimo premiado!»*, *«Décimo sin premio»* o *«Corrección: décimo sin premio»*, solo en la primera comprobación o cuando cambia el resultado.
   - **Avisos de Décimos Eliminados:** Si el décimo al que apunta la alerta ya no existe o el usuario ya no tiene acceso, la tarjeta muestra la insignia deshabilitada **`Décimo eliminado · Sin acceso`**, no navega y al pulsarla informa *«Este décimo ya no existe o ya no tienes acceso a él.»*
   - **Solicitudes de Renuncia ya Resueltas:** Los botones **`Aceptar renuncia`** / **`Rechazar`** solo aparecen si la participación sigue activa con la renuncia pendiente (`waiver_requested`); en solicitudes ya respondidas o de participaciones inexistentes no se muestran.
   - **Bloqueo de Décimos Renunciados:** Si el usuario ya ha renunciado a su participación en el billete al que apunta la alerta (`status === 'RENUNCIADA'`):
     - La tarjeta de alerta y los botones de acción inhabilitan la navegación hacia `/billete/:id`.
     - El enlace *"Ver billete"* se sustituye por la insignia deshabilitada `Participación renunciada · Sin acceso`.
     - Al pulsar la alerta, esta se marca como leída y muestra un toast informativo (`Ya renunciaste a esta participación; no tienes acceso al décimo.`) sin permitir el acceso al billete.
   - Para alertas con participación activa o de propietario, clicar en la alerta o en *"Ver billete"* redirige al detalle del décimo correspondiente.
4. **Deep-Linking Directo desde Notificaciones Web Push (Android PWA):**
   - Al pulsar una notificación Web Push en Android, la aplicación se abre y navega directamente al detalle del billete (`/billetes/:id`) tanto en arranque en frío como con la app en segundo plano.
   - La notificación pulsada se marca automáticamente como leída en segundo plano en Supabase (`is_read = true`).
4 bis. **Activar notificaciones (v1.31.0):** si las notificaciones no están activadas en el dispositivo (permiso sin conceder o desactivadas en el perfil), arriba del listado aparece un recuadro con el icono de campana tachada, *«Activa las notificaciones para enterarte al momento de premios e invitaciones.»* y el botón dorado **`Activar`** (pide el permiso y suscribe el dispositivo; al terminar, *«Notificaciones activadas en este dispositivo.»* y el recuadro desaparece). Si el permiso está bloqueado, el recuadro explica que hay que permitirlas en los ajustes de la app o del navegador. No aparece si ya están activadas o el dispositivo no las admite.
5. **Botón "Leídas todas":** Invoca la RPC `mark_all_notifications_read`, actualizando el estado de lectura y poniendo a 0 el badge de la campana.

---

## 6. Centro Global de Auditoría y Trazabilidad

- **Página:** [`src/pages/AuditPage.tsx`](../src/pages/AuditPage.tsx) + helper puro [`src/lib/auditHelper.ts`](../src/lib/auditHelper.ts)
- **Acceso:** Desde la tarjeta dedicada en **Perfil** (`/perfil`), o ruta directa `/auditoria`. Cuenta con botón superior *"Volver a Perfil"*.
- **Backend:** Tabla inmutable `public.audit_events` (`ticket_id ON DELETE SET NULL`, triggers automáticos de ciclo de vida en `tickets`, `ownership_shares`, `ticket_certifications` y `ticket_handwritten_signatures`, y RLS `SELECT` por `actor_id`, `target_user_id` o acceso al décimo).

### Secciones Principales:
1. **Acordeón de las 4 Reglas de Oro:**
   - 🔒 **Custodia Inmutable:** El custodio registrador inicial nunca puede transferirse a un tercero.
   - ⚖️ **Cero Huérfanos:** La suma de porcentajes de un décimo debe ser siempre exactamente 100,00%.
   - 🛡️ **Trazabilidad Inmutable:** Cada cesión, renuncia y liquidación se registra con estampa de tiempo y usuario.
   - 🤝 **Liquidación Unánime:** La marcación como `LIQUIDADO` exige que todos los participantes confirmen el cobro.
2. **Buscador y Filtros por Categoría:**
   - Barra de búsqueda libre (número de décimo, tipo de evento o nombre del participante).
   - Chips de filtrado rápido: *Todos, Décimos, Participaciones, Firmas y Legal, Premios y Cobros* (mostrando también décimos eliminados con etiqueta `Eliminado` mediante snapshot en `metadata.ticket_number`).
3. **Línea Temporal Global:**
   - Explorador de eventos de toda la plataforma a los que el usuario tiene acceso legítimo, con tarjeta desplegable de metadatos técnicos (dirección IP, navegador, método de origen y hashes).

---

## 7. Mi Perfil, PWA y Ajustes

- **Página:** [`src/pages/ProfilePage.tsx`](../src/pages/ProfilePage.tsx)
- **Servicio Push:** [`src/services/push/pushSubscription.ts`](../src/services/push/pushSubscription.ts)
- **Banner PWA:** [`src/components/pwa/PwaInstallBanner.tsx`](../src/components/pwa/PwaInstallBanner.tsx)
- **Storage:** Bucket Supabase Storage `avatars` con RLS por UID.

### Estructura (v1.33.0, ampliada en v1.34.0)
- Arriba, **`Mi Perfil`** sin subtítulo; tarjeta de identidad (avatar con insignia de cámara, nombre y correo) y tarjeta **`Apariencia`** (`Claro` / `Oscuro` / `Sistema`, sin descripción).
- Una sola tarjeta con filas separadas por líneas sutiles y `›` a la derecha: **`Datos personales`**, **`Notificaciones y dispositivo`**, **`Seguridad`**, **`Historial de movimientos`** (antes «Centro de Auditoría»), **`Décimos archivados (N)`**, **`Ayuda y contacto`** y **`Cuenta`** (v1.34.0: métodos de acceso y **Eliminar mi cuenta** con su explicación y el botón «Solicitar la eliminación»). Al volver de una subpantalla, de Historial o de Ayuda, el perfil reaparece en el mismo punto del scroll. En *Notificaciones y dispositivo* el interruptor se titula **`Activar notificaciones`**. La página de ayuda se titula **`Ayuda y contacto`** (sin subtítulo ni aviso legal), su formulario **`Envía tus dudas o sugerencias`** (sin rótulo «Tipo de mensaje» ni textos de ejemplo) y su enlace superior es **`Volver a Mi Perfil`**. El Historial de movimientos ya no tiene subtítulo ni la tarjeta de garantía técnica. Cada fila abre su subpantalla con `‹` y el título; el botón Atrás de Android vuelve al menú.
- Debajo, separado por una línea: botón **`Cerrar sesión`** (rojo suave) y el enlace a **Términos y Condiciones**.
- En la cabecera aparece una **casita** (junto a compartir y la campana) en todas las pantallas salvo la principal; lleva a la pestaña Décimos.

### Opciones y Controles:
1. **Avatar de Usuario con Selector Dual (Cámara / Galería) y Compresión en Cliente:**
   - Al pulsar sobre el avatar circular o la insignia verde de cámara, se abre un menú inferior (*Action Sheet / Bottom Sheet*) integrado en `z-50` con soporte del botón Atrás de Android (`useModalBackHandler`):
     - **Hacer foto con la cámara:** Dispara el input nativo con `capture="user"` para abrir directamente la cámara del dispositivo móvil.
     - **Elegir de la galería o archivos:** Dispara el explorador de archivos o álbum de fotos del sistema sin forzar la cámara.
     - **Eliminar foto actual:** Disponible si ya existe un avatar registrado, restableciendo el avatar neutral por defecto.
   - Redimensiona automáticamente a 512x512 y convierte la imagen a formato **WebP** en el navegador para ahorrar ancho de banda y optimizar la carga.
   - Sube el archivo al bucket seguro `avatars` en Supabase Storage bajo la carpeta del usuario `auth.uid()`.
2. **Datos Personales Sanitizados:**
   - Campos de *Nombre a mostrar* y *Teléfono de contacto*, protegidos contra inyecciones XSS mediante `sanitizeText`.
3. **Seguridad: huella y código como opciones separadas (`SecurityLockSetupModal.tsx`, `BiometricLockScreen.tsx`, v1.33.0):**
   - Subpantalla **Seguridad** con dos interruptores independientes: **`Bloquear con huella`** y **`Bloquear con código`** (con el enlace **`Cambiar código`** cuando está activo). Ambos vienen desactivados.
   - **Huella:** se activa con un solo toque y **`Registrar huella`**, sin pedir código. Si el navegador no admite huella, el interruptor aparece desactivado con la explicación.
   - **Código:** elegir 4 dígitos y repetirlos. Si ya hay huella, no se pide nada más.
   - **Desactivar** cualquiera de los dos pide verificar con la huella o el código; el otro método sigue activo. Al quitar el último, el bloqueo se desactiva.
   - Si el registro de huella falla muestra **`Reintentar registro de huella`** y un *Detalle técnico* del gestor de llaves (Android sin servicio de llaves: Ajustes → «autocompletado» o «servicio preferido»).
   - **Pantalla de bloqueo:** al abrir la app o tras más de 60 segundos en segundo plano lanza la huella; **`Introducir código de 4 dígitos`** si hay código (5 intentos). **`Entrar con mi correo`** cierra la sesión y borra el bloqueo para volver a entrar con el código por correo; si no hay código se muestra destacado con la explicación *«Tus décimos no se pierden»*.
4. **Gestión de Notificaciones Web Push (VAPID):**
   - Interruptor (*Toggle*) para activar/desactivar notificaciones nativas en el dispositivo. Al activarlo manualmente, se resetea automáticamente a 0 el contador de descartes del onboarding push.
   - Sincronización automática de suscripción en `public.web_push_subscriptions` y actualización reactiva de permisos.
   - Botón *"Enviar notificación de prueba"*: Verifica primero la concesión real de permisos en el sistema operativo (`Notification.permission === 'granted'`), resincroniza silenciosamente la suscripción actual antes del envío (`syncPushSubscription`), invoca la Edge Function `send-push` en modo test y muestra feedback preciso y transparente: confirma el número de dispositivos alcanzados (`sent > 0`) o reporta el error técnico exacto sin emitir falsos positivos.
4. **Instalación de la PWA Multiplataforma (`PwaInstallBanner.tsx`, `usePwaInstall.ts` y `usePwaInstallPrompt.ts`):**
   - **Captura Global en Arranque (`src/main.tsx`):** Escucha `beforeinstallprompt` desde el montaje inicial y persiste el evento en `window.__deferredPwaPrompt`, evitando que la oportunidad de instalación nativa se pierda si el usuario navega entre pantallas antes de abrir el Perfil.
   - **Detección Fidedigna de Modo Standalone:** Comprueba activamente el modo de visualización real (`display-mode: standalone`, `navigator.standalone` y `android-app://`), previniendo que flags caducados de instalaciones anteriores en `localStorage` oculten erróneamente el instalador tras una desinstalación en Chrome Android.
   - **Comportamiento en la Pantalla de Perfil (`ProfilePage.tsx`):**
     - **Si `isStandalone === true`:** Muestra un indicador discreto *"Aplicación instalada en este dispositivo"* con check verde.
     - **Si `isStandalone === false`:** Muestra siempre el botón interactivo *"Instalar aplicación en tu dispositivo"* (tanto en móviles como en PC):
       - Si `deferredPrompt` nativo está disponible: Lanza el diálogo nativo del sistema operativo en un solo toque mediante `prompt()`.
       - Si `deferredPrompt` es `null` (periodo de enfriamiento de Chrome Android tras desinstalar o navegador iOS Safari): Abre un modal guiado con instrucciones directas adaptadas al dispositivo:
         - **Android (Chrome):** *"1. Pulsa el menú ⋮ arriba a la derecha en Chrome · 2. Selecciona «Añadir a pantalla de inicio» o «Instalar aplicación» · 3. Confirma en «Instalar»."*
         - **iPhone / iPad (Safari):** *"1. Pulsa el botón Compartir en la barra inferior · 2. Selecciona «Añadir a pantalla de inicio» · 3. Pulsa «Añadir» arriba a la derecha."*
         - **Escritorio:** *"1. Pulsa el icono de instalación ⊕ en la barra de direcciones · 2. O abre el menú (⋮) y selecciona «Instalar MisDecimos»."*
   - **Modal Flotante Automático (`PwaInstallBanner.tsx`):** Flotante en `z-50` coordinado con `PushPermissionModal` y respetuoso con la navegación táctil y el botón Atrás. Se muestra de forma automática tras 2,5 segundos si la app no está instalada, con un límite máximo de 1 vez por sesión y un tope absoluto de 3 apariciones.
   - **En macOS Safari:** Explica cómo anclar la aplicación al Dock mediante *Archivo → Añadir al Dock*.
5. **Historial de movimientos (antes «Centro de Auditoría»):**
   - Fila del menú con icono de escudo (`ShieldCheck`); navega a `/auditoria`, cuya cabecera se titula «Historial de movimientos».
6. **Cierre de Sesión:**
   - Botón *"Cerrar sesión"* con diseño accesible en rojo suave e icono `LogOut`, confirmación previa, estado de carga durante el proceso y ejecución de `signOut()`, limpiando el estado global y devolviendo al usuario a la pantalla de Login.
7. **Décimos Archivados (`Décimos archivados (X)`) y Términos y Condiciones:**
   - Sección desplegable situada encima de `<VersionBadge />`. Muestra el número de décimos y participaciones archivadas, con acceso directo al detalle (`/billetes/:id`), botón **`Restaurar`** (`ArchiveRestore`, `min-h-[44px]`) que devuelve el décimo a la pantalla principal con el toast *"Décimo restaurado a tu pantalla principal."*, y botón **`Eliminar`** (`Trash2`, `min-h-[44px]`) visible solo para el propietario (`owner_id === user.id`) con confirmación previa.
   - Debajo de los archivados (encima de `<VersionBadge />`), enlace discreto **`Términos y Condiciones de uso`** (mostrando la fecha de aceptación si consta en `profile.terms_accepted_at`) que abre `<TermsAndConditionsModal />` en modo solo lectura.
