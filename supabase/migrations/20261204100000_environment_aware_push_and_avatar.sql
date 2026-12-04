-- =============================================================================
-- Migración: 20261204100000_environment_aware_push_and_avatar.sql
-- Propósito:
--   Que la misma base de código funcione en producción y en el entorno de
--   pre-producción (staging, proyecto lpwhggayqccsmszijmqj) sin editar SQL.
--
--   trigger_send_push_notification y guard_client_profile_write tenían escritos a
--   mano la URL y la clave anon del proyecto de producción. Ahora las leen de
--   Supabase Vault (secretos `app_project_url` y `app_anon_key`) mediante dos
--   funciones auxiliares y, si no existen, usan los valores de producción. En
--   producción no se crea ningún secreto: el comportamiento no cambia.
--
--   En staging se crean los dos secretos (datos públicos: URL y clave anon del
--   propio proyecto) para que el push llame a SU send-push y el avatar se acepte
--   desde SU Storage.
--
--   Las auxiliares solo devuelven esos dos valores concretos (nunca un secreto
--   arbitrario), por lo que pueden ejecutarlas los roles de la API.
-- =============================================================================

create or replace function public.app_project_url()
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select coalesce(
    (select rtrim(decrypted_secret, '/') from vault.decrypted_secrets where name = 'app_project_url' limit 1),
    'https://xmdghpyfrblmtjtevtru.supabase.co'
  );
$$;

create or replace function public.app_anon_key()
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select coalesce(
    (select decrypted_secret from vault.decrypted_secrets where name = 'app_anon_key' limit 1),
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtZGdocHlmcmJsbXRqdGV2dHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NjU2NzIsImV4cCI6MjExMDM0MTY3Mn0.W8VjcQB4nV8IPZGCKsAiZEF-xIza_CZMRdw8LY3f-QM'
  );
$$;

revoke all on function public.app_project_url() from public;
grant execute on function public.app_project_url() to anon, authenticated, service_role;
revoke all on function public.app_anon_key() from public, anon, authenticated;
grant execute on function public.app_anon_key() to service_role;

-- Misma lógica que 20261202100000; solo cambia el origen de la URL y la clave anon.
create or replace function public.trigger_send_push_notification()
returns trigger
language plpgsql
security definer
set search_path = public, auth, net
as $function$
declare
  v_has_active_push boolean;
  v_edge_url text := public.app_project_url() || '/functions/v1/send-push';
  v_anon_key text := public.app_anon_key();
  v_push_secret text;
  v_ticket_id text;
  v_target_url text;
begin
  -- Si es una notificación de prueba directa, la Edge Function ya envía el push directamente
  if NEW.type = 'PUSH_TEST' then
    return NEW;
  end if;

  -- Comprobar si el usuario destinatario tiene suscripciones push activas y push_enabled = true
  select exists (
    select 1
    from public.web_push_subscriptions s
    join public.profiles p on p.id = s.user_id
    where s.user_id = NEW.user_id
      and s.is_active = true
      and p.push_enabled = true
  ) into v_has_active_push;

  if v_has_active_push then
    begin
      -- Resolver ticket_id prioritario desde columna o metadata
      v_ticket_id := coalesce(NEW.ticket_id::text, NEW.metadata->>'ticket_id');

      -- Construir URL canónica de destino para deep-linking directo
      if v_ticket_id is not null and v_ticket_id <> '' then
        v_target_url := '/billetes/' || v_ticket_id;
      elsif NEW.action_url is not null and NEW.action_url <> '' then
        v_target_url := NEW.action_url;
      else
        v_target_url := '/alertas';
      end if;

      -- Secreto compartido con send-push (Supabase Vault)
      v_push_secret := public.get_send_push_webhook_secret();

      -- Invocación asíncrona no bloqueante mediante pg_net con headers de autenticación
      perform net.http_post(
        url := v_edge_url,
        body := jsonb_build_object(
          'userId', NEW.user_id,
          'notificationId', NEW.id,
          'notification_id', NEW.id,
          'ticketId', v_ticket_id,
          'ticket_id', v_ticket_id,
          'title', NEW.title,
          'body', NEW.body,
          'actionUrl', v_target_url,
          'url', v_target_url,
          'metadata', NEW.metadata
        ),
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'apikey', v_anon_key,
          'Authorization', 'Bearer ' || v_anon_key,
          'x-push-secret', coalesce(v_push_secret, '')
        )
      );
    exception when others then
      -- Nunca bloquear una transacción de negocio si falla la red externa
      raise notice 'Error en trigger net.http_post para send-push: %', SQLERRM;
    end;
  end if;

  return NEW;
end;
$function$;

-- Misma lógica que 20261203150000; solo cambia el origen del prefijo de los avatares.
create or replace function public.guard_client_profile_write()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_allowed text[] := array['display_name', 'phone', 'avatar_url', 'push_enabled', 'updated_at',
                            'terms_accepted_at', 'terms_version'];
  v_avatar_prefix text;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  v_avatar_prefix := public.app_project_url() || '/storage/v1/object/public/avatars/';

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

-- =============================================================================
-- ROLLBACK:
-- (No borra datos. En staging, borrar también los secretos de Vault:
--  DELETE FROM vault.secrets WHERE name IN ('app_project_url', 'app_anon_key');)
--
-- CREATE OR REPLACE FUNCTION public.trigger_send_push_notification()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth', 'net'
-- AS $function$
-- declare
--   v_has_active_push boolean;
--   v_edge_url text := 'https://xmdghpyfrblmtjtevtru.supabase.co/functions/v1/send-push';
--   v_anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtZGdocHlmcmJsbXRqdGV2dHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NjU2NzIsImV4cCI6MjExMDM0MTY3Mn0.W8VjcQB4nV8IPZGCKsAiZEF-xIza_CZMRdw8LY3f-QM';
--   v_push_secret text;
--   v_ticket_id text;
--   v_target_url text;
-- begin
--   if NEW.type = 'PUSH_TEST' then
--     return NEW;
--   end if;
--   select exists (
--     select 1
--     from public.web_push_subscriptions s
--     join public.profiles p on p.id = s.user_id
--     where s.user_id = NEW.user_id
--       and s.is_active = true
--       and p.push_enabled = true
--   ) into v_has_active_push;
--   if v_has_active_push then
--     begin
--       v_ticket_id := coalesce(NEW.ticket_id::text, NEW.metadata->>'ticket_id');
--       if v_ticket_id is not null and v_ticket_id <> '' then
--         v_target_url := '/billetes/' || v_ticket_id;
--       elsif NEW.action_url is not null and NEW.action_url <> '' then
--         v_target_url := NEW.action_url;
--       else
--         v_target_url := '/alertas';
--       end if;
--       v_push_secret := public.get_send_push_webhook_secret();
--       perform net.http_post(
--         url := v_edge_url,
--         body := jsonb_build_object(
--           'userId', NEW.user_id,
--           'notificationId', NEW.id,
--           'notification_id', NEW.id,
--           'ticketId', v_ticket_id,
--           'ticket_id', v_ticket_id,
--           'title', NEW.title,
--           'body', NEW.body,
--           'actionUrl', v_target_url,
--           'url', v_target_url,
--           'metadata', NEW.metadata
--         ),
--         headers := jsonb_build_object(
--           'Content-Type', 'application/json',
--           'apikey', v_anon_key,
--           'Authorization', 'Bearer ' || v_anon_key,
--           'x-push-secret', coalesce(v_push_secret, '')
--         )
--       );
--     exception when others then
--       raise notice 'Error en trigger net.http_post para send-push: %', SQLERRM;
--     end;
--   end if;
--   return NEW;
-- end;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.guard_client_profile_write()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_allowed text[] := array['display_name', 'phone', 'avatar_url', 'push_enabled', 'updated_at',
--                             'terms_accepted_at', 'terms_version'];
--   v_avatar_prefix text := 'https://xmdghpyfrblmtjtevtru.supabase.co/storage/v1/object/public/avatars/';
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--   if TG_OP = 'UPDATE' and (to_jsonb(NEW) - v_allowed) is distinct from (to_jsonb(OLD) - v_allowed) then
--     raise exception 'Desde la app solo se pueden cambiar el nombre, el teléfono, la foto y las preferencias'
--       using errcode = '42501';
--   end if;
--   NEW.display_name := btrim(coalesce(NEW.display_name, ''));
--   if char_length(NEW.display_name) < 1 or char_length(NEW.display_name) > 80
--      or NEW.display_name ~ '[[:cntrl:]<>]' then
--     raise exception 'El nombre debe tener entre 1 y 80 caracteres y no puede contener < ni >'
--       using errcode = '22023';
--   end if;
--   if NEW.phone is not null and NEW.phone <> '' and NEW.phone !~ '^[0-9 +().-]{1,20}$' then
--     raise exception 'Teléfono no válido' using errcode = '22023';
--   end if;
--   if NEW.avatar_url is not null and NEW.avatar_url <> ''
--      and NEW.avatar_url is distinct from OLD.avatar_url
--      and not (
--        (starts_with(NEW.avatar_url, v_avatar_prefix || auth.uid()::text || '/') and NEW.avatar_url !~ '[[:space:]"''<>]')
--        or NEW.avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/[A-Za-z0-9/_=.-]+$'
--      ) then
--     raise exception 'La foto de perfil debe subirse desde la app' using errcode = '22023';
--   end if;
--   if NEW.terms_version is not null and char_length(NEW.terms_version) > 40 then
--     raise exception 'Versión de términos no válida' using errcode = '22023';
--   end if;
--   return NEW;
-- end;
-- $function$;
--
-- DROP FUNCTION IF EXISTS public.app_anon_key();
-- DROP FUNCTION IF EXISTS public.app_project_url();
-- =============================================================================
