-- =============================================================================
-- Migración: 20261202100000_send_push_webhook_secret.sql
-- Propósito:
--   Proteger la Edge Function send-push para que solo acepte envíos del trigger
--   de notificaciones. Se genera un secreto aleatorio dentro de Supabase Vault
--   (nunca aparece en Git) y el trigger lo envía en la cabecera `x-push-secret`.
--   La Edge Function lo lee mediante get_send_push_webhook_secret() (solo
--   service_role) y rechaza las llamadas sin él.
--
--   Despliegue seguro: esta migración se aplica ANTES de desplegar la nueva
--   send-push; la versión anterior ignora la cabecera extra, así que las
--   notificaciones siguen llegando durante la transición.
-- =============================================================================

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'send_push_webhook_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'send_push_webhook_secret',
      'Secreto compartido entre el trigger de notificaciones y la Edge Function send-push'
    );
  end if;
end $$;

create or replace function public.get_send_push_webhook_secret()
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select decrypted_secret
  from vault.decrypted_secrets
  where name = 'send_push_webhook_secret'
  limit 1;
$$;

revoke all on function public.get_send_push_webhook_secret() from public, anon, authenticated;
grant execute on function public.get_send_push_webhook_secret() to service_role;

-- Misma lógica que la versión anterior; solo añade la cabecera x-push-secret.
create or replace function public.trigger_send_push_notification()
returns trigger
language plpgsql
security definer
set search_path = public, auth, net
as $function$
declare
  v_has_active_push boolean;
  v_edge_url text := 'https://xmdghpyfrblmtjtevtru.supabase.co/functions/v1/send-push';
  v_anon_key text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhtZGdocHlmcmJsbXRqdGV2dHJ1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3NjU2NzIsImV4cCI6MjExMDM0MTY3Mn0.W8VjcQB4nV8IPZGCKsAiZEF-xIza_CZMRdw8LY3f-QM';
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

-- =============================================================================
-- ROLLBACK:
-- (Antes, volver a desplegar la versión anterior de send-push, que no exige el
--  secreto; si no, las notificaciones push dejarían de enviarse.)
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
--   v_ticket_id text;
--   v_target_url text;
-- begin
--   -- Si es una notificación de prueba directa, la Edge Function ya envía el push directamente
--   if NEW.type = 'PUSH_TEST' then
--     return NEW;
--   end if;
--
--   -- Comprobar si el usuario destinatario tiene suscripciones push activas y push_enabled = true
--   select exists (
--     select 1
--     from public.web_push_subscriptions s
--     join public.profiles p on p.id = s.user_id
--     where s.user_id = NEW.user_id
--       and s.is_active = true
--       and p.push_enabled = true
--   ) into v_has_active_push;
--
--   if v_has_active_push then
--     begin
--       -- Resolver ticket_id prioritario desde columna o metadata
--       v_ticket_id := coalesce(NEW.ticket_id::text, NEW.metadata->>'ticket_id');
--
--       -- Construir URL canónica de destino para deep-linking directo
--       if v_ticket_id is not null and v_ticket_id <> '' then
--         v_target_url := '/billetes/' || v_ticket_id;
--       elsif NEW.action_url is not null and NEW.action_url <> '' then
--         v_target_url := NEW.action_url;
--       else
--         v_target_url := '/alertas';
--       end if;
--
--       -- Invocación asíncrona no bloqueante mediante pg_net con headers de autenticación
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
--           'Authorization', 'Bearer ' || v_anon_key
--         )
--       );
--     exception when others then
--       -- Nunca bloquear una transacción de negocio si falla la red externa
--       raise notice 'Error en trigger net.http_post para send-push: %', SQLERRM;
--     end;
--   end if;
--
--   return NEW;
-- end;
-- $function$;
--
-- DROP FUNCTION IF EXISTS public.get_send_push_webhook_secret();
-- DELETE FROM vault.secrets WHERE name = 'send_push_webhook_secret';
-- =============================================================================
