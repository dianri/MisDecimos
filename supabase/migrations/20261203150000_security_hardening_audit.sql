-- v1.18.1 · Endurecimiento de seguridad tras la auditoría del 2026-12-03.
--
-- 1. Perfiles: cada usuario ve solo su perfil y el de quienes comparten décimo con él; el correo
--    y el teléfono solo los lee el propio usuario (RPC get_my_profile). Ya no se crean perfiles
--    desde la app (los crea handle_new_user) y el perfil propio solo admite cambios validados.
-- 2. Permisos sobrantes: sin escritura directa en audit_events ni creación de notificaciones desde
--    la app; de las notificaciones solo se puede cambiar is_read. is_user_related_to_ticket deja
--    de estar expuesta en la API. Se corrige la condición de ticket_user_notes_insert.
-- 3. Validación en servidor de lo que escribe la app: firmas manuscritas (imagen data:image en
--    base64 y tamaños), certificaciones digitales y eventos legales (longitudes), y límites de
--    longitud en etiquetas, nombre del sorteo y código de barras.
--
-- Los triggers nuevos son de protección (guard_client_*): retornan de inmediato si quien escribe
-- no es un rol de la API, así que no afectan a las RPC, triggers del servidor ni service_role.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. PERFILES
-- ─────────────────────────────────────────────────────────────────────────────

-- ¿Puede el usuario actual ver el perfil p_profile_id? (él mismo o alguien con quien comparte décimo)
CREATE OR REPLACE FUNCTION public.can_view_profile(p_profile_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  with me as (select auth.uid() as uid),
  my_tickets as (
    select t.id from public.tickets t, me where t.owner_id = me.uid
    union
    select s.ticket_id from public.ownership_shares s, me where s.user_id = me.uid
    union
    select i.ticket_id from public.pending_invites i, me
    where i.created_by = me.uid or i.accepted_by_user_id = me.uid
  )
  select
    p_profile_id = (select uid from me)
    or exists (select 1 from public.tickets t join my_tickets m on m.id = t.id where t.owner_id = p_profile_id)
    or exists (select 1 from public.ownership_shares s join my_tickets m on m.id = s.ticket_id where s.user_id = p_profile_id)
    or exists (
      select 1 from public.pending_invites i join my_tickets m on m.id = i.ticket_id
      where i.created_by = p_profile_id or i.accepted_by_user_id = p_profile_id
    )
    or exists (
      select 1 from public.audit_events a, me
      where (a.actor_id = me.uid and a.target_user_id = p_profile_id)
         or (a.target_user_id = me.uid and a.actor_id = p_profile_id)
    );
$function$;

REVOKE ALL ON FUNCTION public.can_view_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_related ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated
  USING (public.can_view_profile(id));

-- Los perfiles los crea handle_new_user (SECURITY DEFINER); la app no inserta perfiles.
DROP POLICY IF EXISTS profiles_insert_own ON public.profiles;

-- Correo y teléfono: fuera de la API para todos; el propio usuario los lee con get_my_profile().
REVOKE SELECT ON public.profiles FROM anon, authenticated;
GRANT SELECT (id, display_name, avatar_url, created_at, updated_at) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_profile()
 RETURNS SETOF public.profiles
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select * from public.profiles where id = auth.uid();
$function$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated, service_role;

-- Cambios del perfil propio desde la app: lista blanca de columnas y valores validados.
CREATE OR REPLACE FUNCTION public.guard_client_profile_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_allowed text[] := array['display_name', 'phone', 'avatar_url', 'push_enabled', 'updated_at',
                            'terms_accepted_at', 'terms_version'];
  v_avatar_prefix text := 'https://xmdghpyfrblmtjtevtru.supabase.co/storage/v1/object/public/avatars/';
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'UPDATE' and (to_jsonb(NEW) - v_allowed) is distinct from (to_jsonb(OLD) - v_allowed) then
    raise exception 'Desde la app solo se pueden cambiar el nombre, el teléfono, la foto y las preferencias'
      using errcode = '42501';
  end if;

  NEW.display_name := btrim(coalesce(NEW.display_name, ''));
  if char_length(NEW.display_name) < 1 or char_length(NEW.display_name) > 80
     or NEW.display_name ~ '[[:cntrl:]<>]' then
    raise exception 'El nombre debe tener entre 1 y 80 caracteres y no puede contener < ni >'
      using errcode = '22023';
  end if;

  if NEW.phone is not null and NEW.phone <> '' and NEW.phone !~ '^[0-9 +().-]{1,20}$' then
    raise exception 'Teléfono no válido' using errcode = '22023';
  end if;

  if NEW.avatar_url is not null and NEW.avatar_url <> ''
     and NEW.avatar_url is distinct from OLD.avatar_url
     and not (
       (starts_with(NEW.avatar_url, v_avatar_prefix || auth.uid()::text || '/') and NEW.avatar_url !~ '[[:space:]"''<>]')
       or NEW.avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/[A-Za-z0-9/_=.-]+$'
     ) then
    raise exception 'La foto de perfil debe subirse desde la app' using errcode = '22023';
  end if;

  if NEW.terms_version is not null and char_length(NEW.terms_version) > 40 then
    raise exception 'Versión de términos no válida' using errcode = '22023';
  end if;

  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS trg_guard_client_profile_write ON public.profiles;
CREATE TRIGGER trg_guard_client_profile_write
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_profile_write();

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. PERMISOS SOBRANTES
-- ─────────────────────────────────────────────────────────────────────────────

-- La auditoría la escriben solo los triggers y las RPC del servidor.
DROP POLICY IF EXISTS audit_events_insert ON public.audit_events;

-- Las notificaciones las crean solo las RPC/Edge Functions; desde la app solo se marcan como leídas.
DROP POLICY IF EXISTS notifications_insert ON public.notifications;

CREATE OR REPLACE FUNCTION public.guard_client_notification_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  if (to_jsonb(NEW) - 'is_read') is distinct from (to_jsonb(OLD) - 'is_read') then
    raise exception 'Desde la app solo se puede marcar la notificación como leída' using errcode = '42501';
  end if;
  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS trg_guard_client_notification_update ON public.notifications;
CREATE TRIGGER trg_guard_client_notification_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_notification_update();

-- No se usa desde la app ni en políticas RLS: fuera de la API.
REVOKE EXECUTE ON FUNCTION public.is_user_related_to_ticket(uuid, uuid) FROM authenticated;

-- Corrección: la condición comparaba s.ticket_id consigo mismo (siempre cierta).
DROP POLICY IF EXISTS ticket_user_notes_insert ON public.ticket_user_notes;
CREATE POLICY ticket_user_notes_insert ON public.ticket_user_notes AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid()) AND public.user_can_access_ticket(ticket_id));

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. VALIDACIÓN EN SERVIDOR
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.guard_client_handwritten_signature_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  NEW.full_name := btrim(coalesce(NEW.full_name, ''));
  if char_length(NEW.full_name) < 1 or char_length(NEW.full_name) > 120 or NEW.full_name ~ '[[:cntrl:]<>]' then
    raise exception 'Nombre no válido (1-120 caracteres)' using errcode = '22023';
  end if;
  if NEW.nif is null or NEW.nif !~ '^[A-Za-z0-9 -]{1,20}$' then
    raise exception 'DNI/NIE no válido' using errcode = '22023';
  end if;
  if coalesce(NEW.phone, '') <> '' and NEW.phone !~ '^[0-9 +().-]{1,20}$' then
    raise exception 'Teléfono no válido' using errcode = '22023';
  end if;
  if NEW.signature_image_b64 is null
     or char_length(NEW.signature_image_b64) > 750000
     or NEW.signature_image_b64 !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'La firma debe ser una imagen PNG, JPEG o WebP en base64 (máx. 750 KB)' using errcode = '22023';
  end if;
  if char_length(coalesce(NEW.signature_sha256, '')) > 128
     or char_length(coalesce(NEW.verification_code, '')) > 40
     or char_length(coalesce(NEW.photo_path, '')) > 300
     or char_length(coalesce(NEW.photo_sha256, '')) > 128 then
    raise exception 'Datos de la firma demasiado largos' using errcode = '22023';
  end if;
  NEW.user_agent := left(NEW.user_agent, 512);
  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS trg_guard_client_handwritten_signature_limits ON public.ticket_handwritten_signatures;
CREATE TRIGGER trg_guard_client_handwritten_signature_limits
  BEFORE INSERT ON public.ticket_handwritten_signatures
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_handwritten_signature_limits();

CREATE OR REPLACE FUNCTION public.guard_client_certification_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  NEW.custodian_user_id := auth.uid();
  NEW.signed_at := now();
  if char_length(btrim(coalesce(NEW.custodian_name, ''))) not between 1 and 120
     or NEW.custodian_name ~ '[[:cntrl:]<>]'
     or NEW.custodian_nif !~ '^[A-Za-z0-9 -]{1,20}$'
     or char_length(coalesce(NEW.cert_issuer, '')) > 300
     or char_length(coalesce(NEW.cert_serial, '')) > 100
     or char_length(coalesce(NEW.signature_b64, '')) > 200000
     or char_length(coalesce(NEW.payload_sha256, '')) > 128
     or char_length(coalesce(NEW.photo_path, '')) > 300
     or char_length(coalesce(NEW.photo_sha256, '')) > 128
     or char_length(coalesce(NEW.verification_code, '')) > 40 then
    raise exception 'Datos de la certificación no válidos o demasiado largos' using errcode = '22023';
  end if;
  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS trg_guard_client_certification_limits ON public.ticket_certifications;
CREATE TRIGGER trg_guard_client_certification_limits
  BEFORE INSERT ON public.ticket_certifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_certification_limits();

CREATE OR REPLACE FUNCTION public.guard_client_legal_event_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  if char_length(coalesce(NEW.actor_name, '')) > 120
     or coalesce(NEW.actor_name, '') ~ '[[:cntrl:]<>]'
     or char_length(coalesce(NEW.actor_nif, '')) > 20
     or char_length(coalesce(NEW.cert_issuer, '')) > 300
     or char_length(coalesce(NEW.cert_serial, '')) > 100
     or char_length(coalesce(NEW.signature_b64, '')) > 200000
     or char_length(coalesce(NEW.payload_sha256, '')) > 128
     or pg_column_size(NEW.metadata) > 8192 then
    raise exception 'Datos del evento legal no válidos o demasiado largos' using errcode = '22023';
  end if;
  return NEW;
end;
$function$;

DROP TRIGGER IF EXISTS trg_guard_client_legal_event_limits ON public.ticket_legal_events;
CREATE TRIGGER trg_guard_client_legal_event_limits
  BEFORE INSERT ON public.ticket_legal_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_client_legal_event_limits();

-- Límites de longitud que aplican a todos (app y RPC). Los datos actuales cumplen holgadamente.
ALTER TABLE public.ownership_shares
  ADD CONSTRAINT ownership_shares_custom_label_length CHECK (custom_label IS NULL OR char_length(custom_label) <= 80);
ALTER TABLE public.pending_invites
  ADD CONSTRAINT pending_invites_custom_label_length CHECK (custom_label IS NULL OR char_length(custom_label) <= 80),
  ADD CONSTRAINT pending_invites_label_length CHECK (label IS NULL OR char_length(label) <= 80);
ALTER TABLE public.tickets
  ADD CONSTRAINT tickets_draw_name_length CHECK (draw_name IS NULL OR char_length(draw_name) <= 120),
  ADD CONSTRAINT tickets_barcode_raw_length CHECK (barcode_raw IS NULL OR char_length(barcode_raw) <= 200),
  ADD CONSTRAINT tickets_serie_length CHECK (serie IS NULL OR char_length(serie) <= 10),
  ADD CONSTRAINT tickets_fraccion_length CHECK (fraccion IS NULL OR char_length(fraccion) <= 10);

-- ROLLBACK: (no borra datos; restaura las políticas, permisos y triggers anteriores)
-- ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_draw_name_length,
--   DROP CONSTRAINT IF EXISTS tickets_barcode_raw_length, DROP CONSTRAINT IF EXISTS tickets_serie_length,
--   DROP CONSTRAINT IF EXISTS tickets_fraccion_length;
-- ALTER TABLE public.pending_invites DROP CONSTRAINT IF EXISTS pending_invites_custom_label_length,
--   DROP CONSTRAINT IF EXISTS pending_invites_label_length;
-- ALTER TABLE public.ownership_shares DROP CONSTRAINT IF EXISTS ownership_shares_custom_label_length;
-- DROP TRIGGER IF EXISTS trg_guard_client_legal_event_limits ON public.ticket_legal_events;
-- DROP FUNCTION IF EXISTS public.guard_client_legal_event_limits();
-- DROP TRIGGER IF EXISTS trg_guard_client_certification_limits ON public.ticket_certifications;
-- DROP FUNCTION IF EXISTS public.guard_client_certification_limits();
-- DROP TRIGGER IF EXISTS trg_guard_client_handwritten_signature_limits ON public.ticket_handwritten_signatures;
-- DROP FUNCTION IF EXISTS public.guard_client_handwritten_signature_limits();
-- DROP POLICY IF EXISTS ticket_user_notes_insert ON public.ticket_user_notes;
-- CREATE POLICY ticket_user_notes_insert ON public.ticket_user_notes AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((user_id = auth.uid()) AND ((EXISTS ( SELECT 1
--    FROM tickets t
--   WHERE ((t.id = ticket_user_notes.ticket_id) AND (t.owner_id = auth.uid())))) OR (EXISTS ( SELECT 1
--    FROM ownership_shares s
--   WHERE ((s.ticket_id = s.ticket_id) AND (s.user_id = auth.uid())))))));
-- GRANT EXECUTE ON FUNCTION public.is_user_related_to_ticket(uuid, uuid) TO authenticated;
-- DROP TRIGGER IF EXISTS trg_guard_client_notification_update ON public.notifications;
-- DROP FUNCTION IF EXISTS public.guard_client_notification_update();
-- CREATE POLICY notifications_insert ON public.notifications AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()));
-- CREATE POLICY audit_events_insert ON public.audit_events AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((actor_id = auth.uid()));
-- DROP TRIGGER IF EXISTS trg_guard_client_profile_write ON public.profiles;
-- DROP FUNCTION IF EXISTS public.guard_client_profile_write();
-- DROP FUNCTION IF EXISTS public.get_my_profile();
-- GRANT SELECT ON public.profiles TO anon, authenticated;
-- CREATE POLICY profiles_insert_own ON public.profiles AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((auth.uid() = id));
-- DROP POLICY IF EXISTS profiles_select_related ON public.profiles;
-- CREATE POLICY profiles_select_authenticated ON public.profiles AS PERMISSIVE FOR SELECT TO authenticated USING (true);
-- DROP FUNCTION IF EXISTS public.can_view_profile(uuid);
-- (Tras revertir, volver a desplegar la versión anterior de la app: la 1.18.1 lee el perfil propio con get_my_profile.)
