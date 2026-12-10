# BUSINESS_RULES.md — Especificación de Reglas de Negocio de MisDecimos

Este documento contiene las reglas de negocio canónicas de **MisDecimos**. Ningún desarrollo en frontend o backend puede contradecir lo aquí estipulado.

---

## 1. Estados del Décimo y Ciclo de Vida

Un décimo (`public.tickets`) atraviesa los siguientes estados:

1. **`PENDIENTE`:**
   - Estado inicial al registrar el décimo.
   - **Permisos de gestión y eliminación:** El propietario puede cancelar invitaciones no reclamadas o borrar el décimo si **ningún** participante tercero tiene una participación en estado `ACEPTADA`. Si existen participaciones aceptadas por otros usuarios, el décimo queda bloqueado contra edición de metadatos o eliminación directa.
2. **`VALIDADO`:**
   - Se alcanza tras ejecutarse la comprobación oficial del sorteo frente a las fuentes de datos.
   - **Independencia de gestión de cuotas no reclamadas:** La validación del sorteo **no bloquea** la gestión de invitaciones pendientes (`status = 'PENDIENTE'`). El propietario puede cancelarlas individualmente o en bloque y recuperar su cuota al 100%, así como añadir nuevas participaciones mientras conserve porcentaje disponible.
   - Asimismo, el propietario puede eliminar el décimo en estado `VALIDADO` siempre que no existan cuotas de terceros con `status = 'ACEPTADA'`.
   - Si el décimo no resulta premiado (`prize_amount_cents = 0`), permanece en este estado para archivo histórico.
3. **`ARCHIVADO`:**
   - La acción de archivar no borra ni modifica globalmente el décimo; se gestiona de forma individual por usuario mediante la tabla de relación `public.ticket_archive_hides`.
   - Cada usuario puede archivar u ocultar décimos de su vista principal sin afectar la visibilidad de los demás cotitulares.
4. **`LIQUIDADO`:**
   - Estado final alcanzado únicamente en décimos con premio (`prize_amount_cents > 0`) cuando **todos los participantes con porcentaje activo (`ACEPTADA`) han confirmado haber recibido su cobro**.

---

## 2. Reparto de Participaciones y Fuente de Verdad Transaccional

1. **Titularidad Inicial:**
   - Todo décimo se crea con un único registro en `public.ownership_shares` asignado al propietario (`role = 'PROPIETARIO'`) con el **100.00%** y estado `ACEPTADA`.
2. **Solo partes iguales, una sola vez (v1.35.0):**
   - Desde la v1.35.0 no hay porcentaje manual: la app ya no puede llamar a `create_manual_participation` (permiso retirado a `authenticated`).
   - Un décimo se reparte una sola vez: `create_equal_split_participations` falla si hay participaciones aceptadas con porcentaje o invitaciones `PENDIENTE` (*«Este décimo ya está repartido…»*). Para volver a repartir hay que eliminar antes todas las participaciones.
   - **Partes exactas (v1.38.0):** todas las participaciones reciben el mismo porcentaje truncado a centésimas (100 % entre 3 → 33,33 % cada una); el propietario se queda las centésimas sobrantes (0,01 % si no participa) y en pantalla ve el mismo porcentaje que los demás.
   - **Editar un décimo (v1.38.0):** solo el propietario, mientras nadie haya aceptado una participación, no haya firmas y no se haya comprobado. Se pueden cambiar número, serie, fracción, sorteo y número de décimos (el precio por décimo se mantiene); queda `DECIMO_EDITADO` en el historial.
   - Un décimo ya comprobado (`last_checked_at`, estado `VALIDADO`/`LIQUIDADO` o con premio; `is_ticket_sharing_closed`) **no se puede compartir**. Las invitaciones pendientes en ese momento se pueden seguir aceptando o rechazando.
   - Cada invitación se guarda en `public.pending_invites` en estado `PENDIENTE` con:
     - Un token criptográfico único (`invite_token` UUID).
     - Un código corto numérico de **6 dígitos** (`short_code`), de fácil dictado o introducción manual.
3. **Reparto a Partes Iguales (Stepper 2 a 10 partes):**
   - El propietario selecciona el número de partes $N$ ($2 \le N \le 10$) y si él participa o no en el reparto.
   - En la app la pregunta es **«¿Te incluye?»**, activada por defecto (v1.19.0). Si el propietario la desactiva, se crean $N$ participaciones para otras personas y su parte es 0%; la hoja lo avisa antes de crear el reparto.
   - El total disponible $Z$ es la cuota del propietario (desde la v1.35.0 ya no se cancelan invitaciones previas: si las hay, el reparto se rechaza).
   - **Fórmula de redondeo anti-pérdidas de céntimos:**
     $$\text{base} = \text{round}\left(\frac{Z}{N}, 2\right)$$
     $$\text{owner\_pct} = Z - \left[\text{base} \times (N - 1)\right]$$
     El propietario absorbe cualquier milésima de céntimo producida por el redondeo para asegurar que la suma exacta de los porcentajes sea siempre idéntica a $Z$ (sin discrepancias de 0.01%).
   - Se actualiza la cuota del propietario a `owner_pct` y se generan $(N - 1)$ invitaciones pendientes con cuota `base`%. Si el propietario decide no participar, su cuota queda en 0.00% y se crean $N$ invitaciones pendientes; el resto del redondeo se suma a la primera (p. ej. 33,34 + 33,33 + 33,33, v1.35.0).
4. **Importes en céntimos que siempre cuadran (`shareAmountAllocation.ts` y `record_ticket_prize_check`):**
   - Al convertir porcentajes en euros (importe base de 20 € o premio), cada partícipe o invitación recibe su parte **redondeada a la baja** y el **depositario absorbe el resto**, igual que absorbe el redondeo de porcentajes.
   - Ejemplo: 20,00 € repartidos 33,34 % + 33,33 % + 33,33 % → **6,68 € + 6,66 € + 6,66 € = 20,00 €** (antes se mostraba 6,67 € × 3 = 20,01 €).
   - **Mismo importe visible para todos (v1.39.2):** en el detalle, en «Nueva participación» y en el PDF del acuerdo cada persona (propietario incluido) ve el mismo porcentaje e importe redondeados a la baja (33,33 % y 6,66 € en un reparto entre 3 de 20 €). El resto (0,01 % y 0,02 € en ese ejemplo) sigue perteneciendo al propietario y solo se indica en una nota del PDF bajo la tabla de partícipes.
   - La misma regla se aplica en el listado («Has ganado»), el detalle (Reparto y tarjeta de premio), Premios y los avisos de premio del servidor. Los avisos muestran los importes en formato español (`1.234,56 €`).
5. **Alias Personalizados y Estado Visual `ENVIADA` (`custom_label`, `shared_at`):**
   - Por defecto las participaciones pendientes se numeran como `Participación 1`, `Participación 2`... (`getShareDisplayName`), pudiendo el propietario editar en cualquier momento su alias (`custom_label`) en `pending_invites` u `ownership_shares`.
   - **Desde la v1.42.0** el alias es una **nota privada del propietario** (`share_owner_notes`, solo la lee él): en las participaciones **aceptadas** se muestra siempre el **nombre real** del partícipe, bloqueado (reparto, «Acuerdo» y PDF), y la nota aparece debajo como «Nota: …»; en las invitaciones **pendientes** la nota sirve de nombre provisional en la pantalla del propietario. Nadie más ve las notas.
   - Al compartir una invitación vía WhatsApp, sistema o copia de código, se registra `shared_at` para mostrar la píldora visual **`ENVIADA`** (`getShareBadgeState`) sin alterar el estado transaccional `status = 'PENDIENTE'`.

---

4. **Varios décimos del mismo número (v1.20.0):**
   - Un registro puede agrupar de 1 a 10 décimos del mismo número, sorteo y serie (`tickets.decimo_count`). La cantidad se fija al crearlo y no se puede cambiar (columna protegida por `guard_client_ticket_update`).
   - El importe jugado (`ticket_price`) es 20 € × N y lo calcula `create_ticket`; el premio (`prize_amount_cents`) es el premio por décimo × N y lo calcula `check-prizes` en el servidor.
   - Las participaciones siguen siendo porcentajes del conjunto: 1 de 3 décimos es el 33,33 %. Los botones «N décimos» solo rellenan el porcentaje equivalente; el reparto exacto en céntimos no cambia.

## 3. Cancelación y Rechazo de Invitaciones Pendientes (Cero Porcentaje Huérfano y Privacidad Estricta)

- **Privacidad Estricta de Invitaciones Pendientes (Cero Fuga de Códigos y PINs):**
  - Las invitaciones en estado `PENDIENTE` (`public.pending_invites`), sus códigos PIN de 6 dígitos (`short_code`), enlaces y códigos QR son **estrictamente confidenciales y de uso exclusivo del propietario del décimo**.
  - **Aislamiento en Base de Datos (RLS):** La política `SELECT` de `public.pending_invites` restringe la lectura únicamente al propietario del décimo (`created_by = auth.uid() OR is_ticket_owner(ticket_id)`) y al participante que ya la haya aceptado formalmente (`accepted_by_user_id = auth.uid()`). Ningún otro participante del décimo (`ownership_shares`) puede consultar ni listar invitaciones en estado `PENDIENTE` ni obtener códigos PIN o tokens por API.
  - **Aislamiento en Interfaz:** En `TicketDetailPage.tsx` y `OwnershipBreakdownCard.tsx`, las tarjetas amarillas de invitaciones pendientes, los botones para ver QR/compartir y las acciones de cancelación se renderizan únicamente cuando `isOwner === true`. Para cotitulares terceros, cualquier cuota pendiente o no asignada se refleja exclusivamente en el gráfico Donut y su leyenda como porcentaje agregado neutro (*"Sin asignar / Pendiente (X%)"*).
- **Cancelación por el Propietario (Individual o Masiva):** El propietario puede cancelar cualquier invitación en estado `PENDIENTE` en cualquier momento antes de su aceptación, tanto individualmente como en bloque mediante `cancel_all_pending_invites`, sin importar si el décimo se encuentra en estado `PENDIENTE`, `VALIDADO` o `ARCHIVADO` (salvo que ya esté `LIQUIDADO`). La función RPC marca la invitación como `CANCELADA` y **suma inmediatamente el porcentaje cancelado a la participación del propietario**.
- **Eliminar una invitación: recuperar o repartir (v1.35.0):** `cancel_pending_invite(p_invite_id, p_mode)` con `p_mode = 'recuperar'` devuelve el porcentaje al propietario; con `'repartir'` lo reparte a partes iguales entre el propietario, las participaciones aceptadas con porcentaje y las invitaciones pendientes restantes (redondeo a la baja; el resto, al propietario) y avisa a cada partícipe que mejora (`SHARE_INCREASED`). Desde la v1.38.0, si el reparto es igualitario se recalcula entero: todas las partes quedan iguales y, con dos personas, al 50 % / 50 %. «Repartir» no está disponible si el décimo ya se comprobó.
- **Repartir a partes iguales desde la tarjeta del propietario (v1.39.0):** si el reparto no es igual, el propietario puede igualarlo deslizando su tarjeta. Entran las participaciones aceptadas, las invitaciones pendientes y el propietario si participa (≥ 0,10 %); si no participa (0 %), no se le incluye. Todas las partes quedan iguales (redondeo a la baja; las centésimas sobrantes, al propietario), se avisa a cada persona cuyo porcentaje cambia y las firmas existentes siguen siendo válidas. No está disponible con el décimo comprobado, validado, liquidado o premiado.
- **Rechazo por el Invitado:** la invitación pasa a `RECHAZADA` y, desde la v1.35.0, **se crea otra invitación del mismo porcentaje** (`pending_invites.regenerated_from = 'RECHAZADA'`) para compartirla con otra persona. Si el décimo ya se comprobó, el porcentaje vuelve al propietario.
- **Invariante:** Bajo ninguna circunstancia puede existir porcentaje huérfano ni la suma total de participaciones activas + invitaciones pendientes puede ser distinta del 100.00%.

---

## 4. Solicitud y Respuesta de Renuncia (Participaciones `ACEPTADA`)

- Una vez que un participante ha aceptado una participación (`status = 'ACEPTADA'`), su derecho es inmutable de forma unilateral.
- Ni el propietario ni un administrador pueden revocar o rebajar dicha cuota arbitrariamente.
- **Flujo de Renuncia Bilateral (Iniciado por el Propietario):**
  1. El propietario pulsa *"Solicitar renuncia"*, ejecutando la RPC `request_share_waiver(share_id)`.
  2. El sistema marca `waiver_requested = true, waiver_requested_at = now()` y emite una notificación de alta prioridad al participante.
  3. El participante dispone de dos opciones exclusivas:
     - **Aceptar renuncia:** El porcentaje del participante pasa a 0.00%, su estado cambia a `RENUNCIADA` y `waiver_requested = false`. Desde la v1.35.0 se crea otra invitación del mismo porcentaje (`regenerated_from = 'RENUNCIADA'`), igual que en la renuncia voluntaria; si el décimo ya se comprobó, el porcentaje vuelve al propietario.
     - **Rechazar renuncia:** Se cancela la petición (`waiver_requested = false`) y la participación se mantiene íntegra y vigente.
     - **Participación firmada con certificado digital:** aceptar la solicitud exige una renuncia firmada (trigger `guard_signed_participation_renounce`). La app no llama a `respond_share_waiver`: explica el motivo y abre la firma electrónica de renuncia (`verify-signature` + `renounce_own_participation`, que también limpia `waiver_requested`). v1.21.1.
- **Renuncia Voluntaria del Participante (`renounce_own_participation`):**
  - Cualquier cotitular con cuota aceptada (`status = 'ACEPTADA'`, `role = 'PARTICIPANTE'`) puede renunciar de forma directa y voluntaria a su participación sin requerir solicitud previa del propietario.
  - **Condiciones:** El décimo no debe encontrarse en estado `LIQUIDADO` ni en estado `VALIDADO` con premio pendiente de cobro (`prize_amount_cents > 0`).
  - **Efectos Atómicos:** Desde la v1.35.0 se crea otra invitación del mismo porcentaje (`regenerated_from = 'RENUNCIADA'`; si el décimo ya se comprobó, el porcentaje vuelve al propietario), la participación pasa al estado `RENUNCIADA` con 0,00%, se limpia cualquier solicitud de renuncia pendiente y se inserta un evento inmutable en `public.audit_events` (`RENUNCIA_VOLUNTARIA_PARTICIPANTE`), notificando al custodio mediante alerta interna y Web Push nativo.
- **Salida Automática y Redirección tras Renunciar:**
  - Al confirmarse cualquier renuncia (voluntaria o aceptando la solicitud del custodio), el participante es redirigido de forma automática e inmediata a la pestaña **Participaciones** (`/?tab=participaciones`) con `replace: true`, eliminando `/billete/:id` del historial del navegador.
  - Se muestra un toast informativo: *"Has renunciado a la participación. El décimo se ha retirado de tus participaciones."*
  - Si el usuario pulsa Atrás en Android o en el navegador, no podrá volver al décimo renunciado.
- **Protección de Acceso a Décimos con Participación Renunciada:**
  - Si un usuario no propietario intenta acceder directamente a `/billetes/:id` de un billete cuya cuota fue renunciada (o no activa), la ficha bloquea la carga, muestra el toast *"Ya no tienes acceso a este décimo porque renunciaste a tu participación."* y redirige de inmediato a `/?tab=participaciones` (`replace: true`).
  - Al confirmarse la renuncia (en la ficha o desde la bandeja de alertas), todas las notificaciones pendientes vinculadas a dicho billete para ese usuario se marcan atómicamente como leídas en Supabase (`is_read = true`).
  - En la bandeja de Alertas (`AlertsPage.tsx`), las alertas asociadas a décimos con participación renunciada inhabilitan el acceso a la ficha, sustituyen el enlace *"Ver billete"* por la insignia `Participación renunciada · Sin acceso` y al pulsarse muestran el aviso informativo sin transferir navegación.

- **Sin volver a firmar (v1.36.0):** si el porcentaje de una participación firmada aumenta (p. ej. al repartir a partes iguales una invitación eliminada), es una mejora: la firma existente sigue siendo válida y no se pide firmar de nuevo. El cambio queda en el anexo cronológico del PDF del acuerdo (rechazos, invitaciones eliminadas con «recuperar» y repartos a partes iguales, tomados de `audit_events`); el cuadro de firmas muestra el porcentaje actual. Solo se admite una firma manuscrita por participación (`guard_client_handwritten_signature_insert`: *«Ya has firmado esta participación»*) y una por custodio y décimo (`ticket_handwritten_signatures_custodian_unique`). Las firmas repetidas creadas entre v1.35.0 y v1.36.0 se conservan; el acuerdo y el PDF muestran la última.

---

## 5. Confirmación de Cobro de Premios y Liquidación Automática

- **Cobro de la Parte del Depositario (`set_owner_prize_collected`):**
  - Desde **`Marcar cobrado`** (tarjeta del listado) o la tarjeta de premio del detalle, el depositario marca o desmarca su parte como cobrada **tras confirmar en un diálogo** que muestra el importe.
  - La RPC valida que quien llama es el depositario y que el décimo tiene premio, registra **`COBRO_PREMIO_CONFIRMADO`** o **`COBRO_PREMIO_DESMARCADO`** en `audit_events` y, si no hay terceros (ni participaciones aceptadas ni invitaciones pendientes), pasa el décimo a `LIQUIDADO` (o lo devuelve a `VALIDADO` al desmarcar).
- **Flujo Bilateral de Solicitud y Confirmación de Cobro:**
  1. **Solicitud iniciada por el Custodio (`request_prize_payout_confirmation`):**
     - En décimos con premio (`prize_amount_cents > 0`), el custodio propietario dispone del menú contextual de tres puntos (`MoreVertical`) en cada tarjeta de cotitular con cuota aceptada que figure como `PENDIENTE DE COBRO`.
     - Al pulsar *"Solicitar confirmación de cobro"* (o *"Reenviar solicitud de cobro"* si ya se envió), la RPC transaccional registra `prize_payout_requested_at = now()`, emite el evento inmutable `SOLICITUD_CONFIRMACION_COBRO` en `audit_events` y despacha una notificación en `public.notifications` con deep link al décimo, activando el envío Web Push nativo a Android.
     - La tarjeta del cotitular refleja un banner informativo en ámbar suave: *"Solicitud de confirmación de cobro enviada. Esperando respuesta del participante."*
  2. **Confirmación con un toque por el Cotitular (`confirm_prize_payout_received` / `confirm_prize_received`):**
     - El participante visualiza de forma destacada en su propia tarjeta de cotitular (y en la tarjeta superior de premio) el botón interactivo *"Confirmar cobro recibido (X,XX €)"*.
     - Al ser presionado, la RPC valida la identidad del participante y marca `prize_paid_confirmed = true, prize_paid_confirmed_at = now()`, registrando el evento de auditoría `COBRO_PREMIO_CONFIRMADO` y notificando de inmediato al custodio.
  3. **Cierre y Liquidación Automática:**
     - Si tras dicha confirmación **todas** las cuotas activas (`ACEPTADA`) del décimo tienen `prize_paid_confirmed = true`, el estado del décimo cambia automáticamente a `LIQUIDADO` y se emite el evento `DECIMO_LIQUIDADO`.
  4. **Avisos de simulación (v1.18.3):** una simulación avisa a los partícipes como un premio real, pero el aviso y el push empiezan por «🧪 Simulación:» y aclaran que no es un premio real (`metadata.simulated = true`). Desde la v1.18.4 lo mismo ocurre con la solicitud y el recordatorio de cobro de un premio simulado.
  5. **Restablecimiento Limpio en Simulaciones:**
     - Al restablecer una simulación con `reset_ticket_prize_simulation`, se purgan automáticamente `prize_paid_confirmed`, `prize_paid_confirmed_at`, `prize_payout_requested_at` y `prize_payout_requested_by`, devolviendo el décimo a su estado inicial íntegro.

---

## 5 bis. Integridad: los datos críticos solo los cambia el servidor

- Importes de premio, estado del décimo, datos del sorteo (número, serie, fracción, fecha, precio), porcentajes, roles y estados de participaciones e invitaciones **solo se modifican mediante las RPC del servidor**, que validan las reglas (reparto ≤ 100 %, permisos, auditoría).
- Desde la app solo se escriben directamente: notas privadas del propietario (`share_owner_notes`, desde la v1.42.0; antes el alias `custom_label`) y marca de enviada (`shared_at`) de participaciones e invitaciones, y el cobro de la **propia** participación. Ningún usuario puede crear o borrar participaciones o invitaciones fuera de las RPC, ni añadirse a un décimo ajeno.

---

## 6. Sorteos Admitidos, Captura GS1-128 y Boleto Realista

- **Sorteos Exclusivos Admitidos:** La plataforma opera exclusivamente con los dos grandes sorteos extraordinarios de Lotería Nacional:
  1. **Lotería de Navidad (`NAVIDAD`):** Sorteo celebrado el 22 de diciembre, precio oficial 20,00 € por décimo.
  2. **Sorteo de El Niño (`EL_NINO`):** Sorteo celebrado el 6 de enero, precio oficial 20,00 € por décimo.
  *(Quedan expresamente excluidos los sorteos ordinarios de jueves y sábados para focalizar la experiencia en custodia compartida de sorteos extraordinarios).*
- **Captura y Prueba Gráfica en Certificación Legal:**
  - El alta de décimos en el listado se realiza mediante **Código de Barras GS1-128 / Code-128** o **Entrada Manual Asistida**. Al escanear un décimo válido con la cámara, el escáner captura automáticamente el fotograma completo del visor (ancho máx. 1280 px, huella `SHA-256`) y lo precarga en el bucket privado `ticket-certifications` para **Certificación Legal** sin bloquear el alta si fallase.
  - Dentro de la pestaña **Certificación Legal**, la fotografía del anverso es compartida entre **Certificado Digital** y **Firma Manuscrita**, manteniendo activos **`Repetir foto`** y **`Elegir otro archivo`** para el depositario mientras no exista certificación digital (`!certification`).
- **Renderizado del Boleto Realista y Sello Digital (`<RealisticTicketCard />`):** La interfaz web utiliza el motor vectorial hiperrealista nativo (con orla guilloché, capilla artística con **`SELLO DIGITAL`** interactivo —`SIN FIRMAR` o `FIRMADO` como acceso directo a `Certificación Legal`—, tipografía matricial y código GS1-128), asegurando renderizado instantáneo y fallback anti-imagen rota sin errores 404. El disparador oculto de 5 pulsaciones del modo simulación de premios (solo propietario) reside en el recuadro **`NÚMERO / SERIE / FRACCIÓN`**.

---

## 7. Verificación Oficial de Premios

- Las comprobaciones de premios se ejecutan primariamente contra los endpoints oficiales de alta disponibilidad de El País / SELAE:
  - Lotería de Navidad: `https://api.elpais.com/ws/LoteriaNavidadPremiados?n=XXXXX`
  - Sorteo de El Niño: `https://api.elpais.com/ws/LoteriaNinoPremiados?n=XXXXX`
- **Avisos al comprobar un décimo:**
  - Reciben el aviso, una sola vez cada uno: los partícipes con participación aceptada, el depositario (aunque no tenga participación propia) y quien realiza la comprobación.
  - Se avisa en la primera comprobación y, después, solo cuando cambia el resultado (importe distinto al anterior). Repetir la comprobación con el mismo resultado no genera avisos.
  - Con premio: *«¡Décimo premiado!»* con el importe y, para quien tiene participación, su parte. Si había otro importe antes, el texto lo indica como resultado actualizado.
  - Sin premio: *«Décimo sin premio»*; si antes figuraba con premio: *«Corrección: décimo sin premio»* indicando el importe anulado.
  - El importe solo lo registra el servidor (`check-prizes`); ningún usuario puede fijarlo directamente.
- Para sorteos ya celebrados de años anteriores se usa el histórico oficial embebido en la Edge Function `check-prizes` (`historicalDraws.ts`): Navidad 2020–2025 y El Niño 2020–2026. La pedrea está en todos los años de Navidad (2020–2025). Las de 2020–2022, 2024 y 2025 salen de las listas oficiales de SELAE y la de 2023 del listado de RTVE. Si un sorteo del histórico no tuviera la pedrea, la app avisaría de que el resultado no la incluye.
- **Orden de fuentes en sorteos en curso:** 1) API de El País; 2) si falla, o sigue sin datos 30 minutos después del inicio del sorteo, listado de respaldo de RTVE (NumerosLoteriaNavidad), que se registra como **provisional**; 3) solo si fallan las dos, la app ofrece comprobar el décimo en RTVE o El Mundo, sin registrar nada. Cuando El País vuelve a responder, su resultado prevalece y solo se avisa si cambia el importe.
- **Bloqueo de Comprobación Previa al Sorteo (Anti-Falsos Negativos):**
  - Ningún décimo puede comprobarse antes de la fecha y hora oficial de inicio del sorteo en hora peninsular española (`Europe/Madrid` CET):
    - **Lotería de Navidad (`NAVIDAD`):** 22 de diciembre a las 09:00 CET.
    - **Sorteo de El Niño (`EL_NINO`):** 6 de enero a las 12:00 CET.
  - La ausencia de resultados en la API antes de la fecha oficial **jamás** se interpreta como *"Sin premio (0,00 €)"* ni modifica el estado del billete a `VALIDADO`.
  - Los décimos permanecen en estado `PENDIENTE` con todas las acciones de gestión, reparto y cancelación de cuotas activas.
  - La Edge Function `check-prizes` valida en servidor la hora oficial y rechaza cualquier consulta prematura con el código `DRAW_NOT_HELD_YET` sin persistir mutaciones en base de datos.
  - Si la API indica que el sorteo aún no tiene resultados (`error: 1` o `status: 0`) o que está en curso (`status: 1`), se responde con `DRAW_IN_PROGRESS` sin registrar el décimo como no premiado. Durante el sorteo se informa del importe provisional si el número ya tiene premio, pero no se guarda hasta que termina (faltan pedrea, terminaciones y reintegros).
  - Con el sorteo terminado se registra el resultado como `provisional` (listas 2 y 3) o `final` (lista oficial, 4).
  - Si el servicio de resultados falla o no responde en 10 s, se indica que se reintente más tarde (`PROVIDER_UNAVAILABLE`) y no se registra nada.

---

## 8. Visibilidad y Cómputo de Participaciones Renunciadas

- Si un participante renuncia a una participación (`ownership_shares.status = 'RENUNCIADA'` y `percentage = 0`), ese décimo:
  1. **Deja de computar como billete activo** en la tarjeta superior **"BILLETES ACTIVOS"** (`totalActivosCount`) para dicho usuario en `TicketsPage`.
  2. **Queda excluido del total métrico "TOTAL PREMIOS"** (`totalPremiosGanados`) del usuario.
  3. **Desaparece de la pestaña "Participaciones"** del usuario y de la pestaña **"Archivados"** del usuario.
  4. **Trazabilidad intacta:** Permanece inmutable en el registro de auditoría (`audit_events`) con `ticket_id ON DELETE SET NULL`, snapshot completo en `metadata` (`jsonb`) y visibilidad garantizada por RLS para actor (`actor_id = auth.uid()`), destinatario (`target_user_id = auth.uid()`) y participantes, incluso tras renunciar o eliminar un décimo.
- **Activar notificaciones (v1.31.0):** la pantalla de Notificaciones ofrece «Activar» mientras el dispositivo no tenga el permiso concedido o el perfil tenga las notificaciones desactivadas; activar aquí equivale a activarlas en Perfil.
- **Importe de una invitación (v1.29.0):** la participación se calcula sobre el importe total del décimo (`ticket_price`, que incluye todos los décimos del mismo número), redondeado al céntimo; si no hay importe, 20 € por décimo. El botón «Repartir mi X %» reparte la cuota que conserva el propietario y no se bloquea porque haya participaciones aceptadas.
- **Resumen de Participaciones (v1.34.0):** «Firmados: X de Y» cuenta las participaciones activas en las que el usuario ha firmado el acuerdo (firma táctil o con certificado), según los eventos legales registrados en el servidor. **Desde la v1.41.1** cuenta las participaciones cuyo décimo ha firmado el **propietario** (certificado digital o firma táctil del depositario), igual que el escudo dorado de la tarjeta.
- **Bloqueo al abrir (v1.33.0):** opcional y desactivado por defecto. La huella y el código de 4 dígitos son métodos independientes: se puede activar cualquiera de ellos o los dos, y desactivar uno no quita el otro. Si la huella falla y no hay código, «Entrar con mi correo» cierra la sesión y borra el bloqueo del dispositivo; se vuelve a entrar con el código por correo sin perder nada (los datos están en el servidor). Con código, 5 fallos cierran la sesión.
- **Pestañas de la lista (v1.32.0):** **Décimos** son los décimos que guardas tú (eres el depositario), los compartas o no; **Participaciones** son las partes que tienes en décimos que guarda otra persona; **Premiados** reúne los de ambas con premio. «Jugado» en cada pestaña es tu parte del precio. En Décimos, «Compartidos» cuenta los que tienen participaciones de otras personas aceptadas o pendientes, o invitaciones pendientes; la etiqueta «Compartido con N» de la tarjeta solo cuenta participaciones aceptadas. Lo que sigue sobre «Compartidos/Aceptados» describe la versión anterior.
- **Pestañas y resúmenes de la lista (v1.28.0):** un décimo está en **Compartidos** si es una participación que te han dado o si es tuyo y tiene participaciones de otras personas `ACEPTADA`/`PENDIENTE` o invitaciones `PENDIENTE` (las renunciadas no cuentan). «Compartes con N» cuenta personas distintas con participación `ACEPTADA` (sin contarte a ti); «Aceptados» son los décimos compartidos sin ninguna participación ni invitación pendiente. «Sorteados» incluye los décimos ya comprobados y los de fecha anterior a hoy (hora de Madrid); el del día del sorteo no cuenta hasta comprobarlo. El número de décimos (`×N`) solo lo ve el propietario.

---

## 9. Acuerdo (antes «Certificación Legal»), Custodia y Firma de Participaciones

- **Naturaleza del acuerdo (v1.27.0):** la app no certifica ni da fe pública; la sección «Acuerdo» deja constancia privada entre los participantes. En pantalla, PDF y avisos se habla de «acuerdo» y de «firma táctil» (antes «manuscrita»); internamente los tipos de evento y tablas conservan sus nombres (`CUSTODY_CERTIFIED`, `ticket_certifications`…). Una participación renunciada se muestra como «Rechazada» en el detalle; el registro de auditoría y el PDF mantienen «renuncia». La foto del décimo se hace siempre desde «Acuerdo» (el escáner ya no la guarda). En la lista, el escudo dorado indica que el décimo está firmado, con firma táctil o con certificado digital (desde v1.36.0 el mismo icono para los dos); sin firma no aparece ningún icono.

0. **Integridad del anexo legal:** las certificaciones, firmas manuscritas y eventos legales no se pueden modificar ni borrar. Solo el depositario registra la custodia; cada partícipe solo puede aceptar, firmar o renunciar sobre su propia participación, y el porcentaje, el importe y la fecha de cada evento los fija el servidor.
1. **Dos Niveles de Garantía Legal:**
   - **Certificado Digital (Validez jurídica plena):** Permite al depositario certificar la custodia (`CUSTODY_CERTIFIED`) y a los partícipes firmar su participación (`PARTICIPATION_SIGNED`) mediante **AutoFirma** (escritorio y Android/iOS a través del relay HTTPS `autofirma-relay`) o mediante certificado **`.p12 / .pfx`** procesado en memoria en cliente (`node-forge`). Desde la v1.18.2 la firma se verifica y registra en el servidor (`verify-signature`): solo se admiten certificados de FNMT, ACCV, Izenpe o Firmaprofesional (DNIe pendiente), la identidad se toma del certificado y el servidor genera el código de verificación único (`MD-AAAA-XXXX-XXXX`).
   - **Firma Manuscrita (Acuerdo privado simple):** Permite al depositario (`HANDWRITTEN_CUSTODY_SIGNED`) y a los partícipes (`HANDWRITTEN_PARTICIPATION_SIGNED`) suscribir un acuerdo privado mediante lienzo táctil en pantalla (`SignaturePadCanvas`) con nombre completo y DNI/NIE validado (sin campo de teléfono).
2. **Precedencia Absoluta de Identidad del Certificado Digital:**
   - Si el depositario o un partícipe en su `participation_id` activo dispone de firma con **Certificado Digital**, su identidad verificada (`Nombre completo` y `NIF/DNI/NIE` extraídos del certificado X.509) prevalece automáticamente sobre cualquier dato previo de Firma Manuscrita, bloqueando (`readOnly`/`disabled`) los campos de identidad en el formulario manuscrito, en la UI de firmas registradas y en el Documento Legal PDF.
3. **Aislamiento Estricto por `participation_id` Activo:**
   - La comprobación de firma digital o manuscrita de un partícipe se evalúa exclusivamente por el `id` de su participación vigente (`ACEPTADA` / `PENDIENTE`), sin heredar jamás firmas de participaciones históricas ya renunciadas o canceladas aunque pertenezcan al mismo usuario y décimo.
4. **Blindaje de Renuncias de Igual Nivel:**
   - Toda participación firmada con **Certificado Digital** (`PARTICIPATION_SIGNED`) exige obligatoriamente firma electrónica de renuncia (`PARTICIPATION_RENOUNCED`) desde **Certificación Legal**, **Reparto**, **Notificaciones** y a nivel de base de datos mediante el trigger `BEFORE UPDATE` (`trg_guard_signed_participation_renounce`) sobre `public.ownership_shares`.
4b. **Sección «Certificar» (v1.19.0):**
   - La foto del anverso es obligatoria para las dos formas de firma (manuscrita y certificado digital) y solo la sube el propietario; el partícipe la ve cuando existe.
   - El propietario y el partícipe firman la misma declaración simple (`certificationTexts.ts`): el propietario declara *tener en propiedad* el décimo y *haber compartido* las participaciones; el partícipe confirma su porcentaje. Se muestra en pantalla, en el modal de firma, en la firma manuscrita y en el PDF. El texto no forma parte del documento firmado (payload canónico), así que las firmas anteriores siguen siendo válidas. Desde v1.21.2 la firma manuscrita no pide marcar una casilla: el texto se muestra antes del trazo y dibujar y guardar la firma es el acto de aceptación (igual que la firma con certificado).
   - El partícipe puede firmar (con cualquiera de los dos métodos) cuando el propietario ya ha firmado con cualquiera de ellos; antes solo puede solicitarle la firma. Esta regla se aplica en la app; el servidor sigue aceptando la firma del partícipe sobre su propia participación activa.
   - La renuncia es una acción aparte de «Certificar» y mantiene el blindaje del punto 4.
   - **Lista «Firmas» (v1.21.0):** una sola lista con el propietario en primer lugar, las participaciones y las invitaciones pendientes. Las participaciones renunciadas no muestran firmas aunque las tuvieran. La foto guardada al escanear el décimo vale para las dos formas de firma.
5. **Documento Legal PDF Unificado (`generateLegalCustodyPdf`):**
   - Se exporta desde un único botón **`Descargar Documento Legal (PDF)`**, válido tanto si existe Certificado Digital como si únicamente existen Firmas Manuscritas.
   - Incluye: **Sección 1** (datos del décimo, fotografía del anverso y `SHA-256`), **Sección 2** (certificación digital del depositario o aviso de acuerdo privado manuscrito), **Sección 3** (cuadro con participaciones `ACTIVA`, invitaciones `SIN RECLAMAR` y `RENUNCIADA` a 0%, priorizando la identidad del certificado digital) y **Sección 4** (anexo cronológico inmutable en español con `PARTICIPATION_ACCEPTED`, firmas y renuncias, huellas `SHA-256` e imágenes PNG de las firmas manuscritas incrustadas inline en orden temporal).
6. **Notificación Automática de Custodia a Partícipes (`CUSTODY_CERTIFIED`):**
   - Cada vez que el depositario registra la firma de custodia del décimo (ya sea mediante **Certificado Digital** o mediante **Firma Manuscrita**), el servidor (`notify_custody_signed`, tras comprobar que la firma existe) notifica de forma automática y no bloqueante (`public.notifications`, tanto in-app como Web Push) a todos los partícipes activos (`ACEPTADA`, excluyendo al propio depositario y las participaciones `RENUNCIADA`/`CANCELADA`/`RECHAZADA`) con enlace directo a `?tab=certification`.
7. **Precarga y Reemplazo de la Prueba Gráfica del Anverso:**
   - Si el décimo fue dado de alta mediante el escáner GS1-128, la fotografía capturada automáticamente del visor se precarga en `Certificación Legal` (con su `SHA-256`) y puede sustituirse libremente por el depositario mientras no haya firmado con Certificado Digital (`canReplaceCertificationPhoto`).
8. **Aceptación Obligatoria de Términos y Condiciones (`CURRENT_TERMS_VERSION`):**
   - Todo acceso por OTP en `LoginPage.tsx` requiere aceptar la versión vigente de **Términos y Condiciones de uso** (`2026-11-v1`, 7 apartados en `src/lib/termsAndConditions.ts`), persistiendo `terms_accepted_at` y `terms_version` en `public.profiles` al iniciar sesión y ofreciendo consulta permanente desde **Mi Perfil**.

---

## 10. Motor Histórico Oficial (2020–2025) y Reglas de Escrutinio SELAE

- **Base de Datos Histórica Integrada:**
  - Cubre todos los sorteos oficiales de Lotería de Navidad (22 de diciembre) y El Niño (6 de enero) de los años 2020, 2021, 2022, 2023, 2024 y 2025.
- **Reglas Oficiales de Escrutinio Matemático:**
  1. **Lotería de Navidad (`NAVIDAD`):**
     - **Premios Mayores:** 1.º premio / El Gordo (400.000 €/décimo), 2.º premio (125.000 €), 3.º premio (50.000 €), 4.º premios (20.000 € c/u), 5.º premios (6.000 € c/u).
     - **Aproximaciones (±1):** Anterior y posterior al 1.º premio (2.000 €); anterior y posterior al 2.º premio (1.250 €).
     - **Centenas (Primeros 3 dígitos):** Centena del 1.º, 2.º, 3.º y 4.º premios (100 € por décimo). Pueden acumular con terminaciones de premios distintos.
     - **Dos Últimas Cifras:** Coincidencia con las 2 últimas cifras del 1.º, 2.º o 3.º premio (100 € por décimo). La coincidencia con las 2 últimas cifras del Gordo subsume el reintegro de 20 € (no suma 120 €).
     - **Reintegro:** Coincidencia de la última cifra con el Gordo (20 € por décimo), aplicable si no ha ganado ya la terminación de 2 cifras del Gordo.
  2. **Sorteo de El Niño (`EL_NINO`):**
     - **Premios Mayores:** 1.º premio (200.000 €/décimo), 2.º premio (75.000 €), 3.º premio (25.000 €).
     - **Aproximaciones (±1):** Anterior y posterior al 1.º premio (1.200 €); anterior y posterior al 2.º premio (610 €).
     - **Extracciones y Terminaciones Especiales:**
       - Extracciones de 4 cifras (350 €/décimo).
       - Extracciones de 3 cifras y centenas (100 €/décimo).
       - Extracciones de 2 cifras (40 €/décimo).
       - Reintegros especiales (3 reintegros oficiales: última cifra del 1.º premio + 2 números adicionales, 20 €/décimo).
     - **Regla de No-Solapamiento de Terminaciones:** Los premios mayores tienen prioridad absoluta sobre terminaciones. Las extracciones de 4, 3, 2 cifras y reintegros se evalúan por sufijo de mayor a menor sin acumulación sobre el mismo sufijo.
- **Persistencia Transaccional y Confirmación 0 €:**
  - Para billetes históricos no premiados (0 €), el sistema registra el billete como `VALIDADO` con fuente `historico_oficial` y muestra confirmación nítida sin banners de error.

## 11. Dominio, Enlaces y Datos Locales del Dispositivo

- **Dominio oficial:** `https://www.misdecimos.es`. Los enlaces de invitación (`/invite/<token>`) y el mensaje para compartir la app se generan siempre con ese dominio (o con el origen desde el que se usa la app). Los enlaces antiguos de `misdecimos.dianrie.com` siguen siendo válidos: el escáner los reconoce y el dominio anterior redirige al nuevo conservando la ruta.
- **Datos ligados al dominio:** la sesión, el bloqueo con huella y código de 4 dígitos, la suscripción a avisos push y la app instalada se guardan por dominio en el dispositivo. Al cambiar de dominio, el usuario inicia sesión de nuevo y vuelve a activar huella, código y avisos. Los décimos, participaciones y notificaciones viven en el servidor y no se pierden.
- **Huella:** la llave de acceso se registra para `misdecimos.es`, por lo que sirve tanto con `www` como sin él.

## 12. Métodos de Acceso y Textos Legales

- **Métodos de acceso:** código de 6 dígitos por correo y **Continuar con Google** (la contraseña solo existe para cuentas creadas por el administrador y su enlace solo se muestra en la app de Android o con `?acceso=revisor`, v1.30.0). Ambos exigen aceptar los Términos y Condiciones vigentes. Una misma persona con el mismo correo es un único usuario aunque use los dos métodos. El bloqueo con huella o código de 4 dígitos es una protección local adicional, no un método de acceso.
- **Eliminación de cuenta (v1.24.0):** por solicitud desde Perfil o por correo a `privacidad@misdecimos.es` desde el correo de la cuenta; se atiende en un máximo de 30 días. Se eliminan los datos propios (cuenta, perfil, décimos no compartidos, notas, avisos, suscripciones push, invitaciones pendientes). Los datos de décimos compartidos con otras personas (porcentaje, auditoría, cobros, firmas y certificados) se conservan bloqueados hasta 5 años desde el sorteo para proteger a las demás partes, mostrando «Usuario eliminado».
- **Eliminación de cuenta automática (v1.40.0):** la pide el propio usuario desde Perfil → Cuenta (escribiendo ELIMINAR) y la ejecuta el servidor (`request_account_deletion`):
  - **Décimos compartidos vivos** = décimos con otra persona `ACEPTADA` en los que el usuario es propietario o partícipe aceptado, no `LIQUIDADO`, con premio (`prize_amount_cents > 0`) o sin comprobar y con sorteo de hace menos de 3 meses; nunca bloquea un sorteo de hace más de 5 años.
  - **Sin décimos vivos:** se elimina al momento. **Con décimos vivos:** se aplaza (RGPD art. 17.3.e), se avisa a cada parte (`ACCOUNT_DELETION_REQUESTED`), el usuario puede seguir usando la app o cancelarla (`ACCOUNT_DELETION_CANCELLED`) y `process_account_deletions` (pg_cron, diario) la completa cuando ya no hay bloqueos.
  - **Al eliminar:** se borran los décimos propios sin nadie más en el reparto, notas, avisos, push, mensajes de ayuda, ocultaciones de archivados y la foto; las invitaciones pendientes de sus décimos conservados se anulan devolviendo el % al propietario; correo, teléfono y metadatos se vacían y en Auth se cambia el correo por uno `.invalid`, se bloquea (`banned_until = infinity`), se borran identidades (Google), MFA y sesiones. Si vuelve a entrar con su correo, se crea una cuenta nueva y vacía.
  - **Se conserva para proteger a las demás partes:** el **nombre tal como figuraba** (no se cambia a «Usuario eliminado»), participaciones, auditoría, cobros, firmas, DNI/NIE y certificados; cada parte recibe `ACCOUNT_DELETED` con enlace al acuerdo para descargar el PDF. Correo y teléfono pasan a `account_deletion_archive` (solo administrador, para requerimientos legales).
  - **Purga a los 5 años** desde el último sorteo conservado: se borran sus firmas, certificados y eventos legales (única excepción a la inmutabilidad, con `app.account_purge`), se vacía el archivo y su nombre pasa a «Usuario eliminado».
- **Acceso con contraseña (v1.23.0):** solo para cuentas a las que el administrador asigna contraseña en Supabase (p. ej. la cuenta de revisión de Google Play). La app no permite crear ni cambiar contraseñas, así que los usuarios normales siguen entrando con código o con Google. Exige aceptar los Términos igual que los otros métodos.
- **Google en la app instalada de iPhone:** no se ofrece (la sesión se quedaría en Safari); se usa el código por correo.
- **Testers de Google Play (v1.25.0):** cualquiera puede apuntarse en `/testers` con su correo de Google; el propietario recibe un aviso y lo añade a mano a la lista de testers de Play Console. Un mismo correo solo se registra una vez, pero puede reenviar el formulario hasta generar 3 avisos en total; al cuarto intento se le indica que espere la respuesta y revise el correo no deseado. Se admiten como mucho 5 altas nuevas por hora desde la misma conexión. El correo solo se usa para invitar a la prueba y puede borrarse a petición. En iPhone no hay app nativa: se usa la web, instalable desde Safari.
- **Ayuda y sugerencias (v1.26.0):** solo los usuarios con sesión pueden enviar mensajes desde `/ayuda`, como máximo 3 por hora y 10 por día. El mensaje se envía al propietario con el nombre visible, el correo de la cuenta (para responder) y la versión de la app; se guarda para poder atenderlo y se borra si se elimina la cuenta.
- **Términos y Condiciones v2 (v1.39.2):** versión `2026-12-v2`, actualizada el 9 de diciembre de 2026, con 8 apartados redactados por el propietario.
- **Términos y Política de Privacidad v3 (v1.41.0):** versión `2026-12-v3`, actualizadas el 10 de diciembre de 2026 con el texto del propietario tal cual (Términos en 8 apartados; Privacidad en 9). Al cambiar de versión los Términos, **quien ya tenía sesión debe aceptarlos de nuevo** antes de seguir; si no los acepta, solo puede cerrar sesión. La aceptación queda en `profiles.terms_accepted_at` / `terms_version`.
- **Notas en la lista (v1.41.0):** las notas privadas de cada usuario se ven en su propia tarjeta (una línea con «…»); nadie ve las notas de otro.
- **Eliminar un décimo (v1.39.2):** solo el propietario, si no está liquidado y nadie ha aceptado una participación; desde Archivados tampoco si tiene invitaciones sin reclamar (*«Los décimos compartidos no se pueden eliminar de archivados.»*). Lo decide y confirma el servidor (`delete_own_ticket`), así que la app solo dice «eliminado» si de verdad se ha borrado.
- **Textos legales públicos:** `/privacidad` (Política de Privacidad, contacto `privacidad@misdecimos.es`) y `/terminos` (los mismos Términos que se aceptan al entrar).
