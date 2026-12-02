-- =============================================================================
-- Migración: 20261202150100_remove_transitional_client_permissions.sql
-- Propósito (seguridad): retira los dos permisos transitorios que se dejaron para
-- apps con versiones antiguas en caché (v1.13 y v1.14.3). Desde la v1.14.3 la app
-- usa exclusivamente RPC para estas operaciones (lo comprueba notificationsGuard.test.ts).
--   1. notifications_insert: ya no admite crear avisos de firma (CUSTODY_CERTIFIED /
--      CUSTODY_SIGN_REQUEST) para otros usuarios; solo filas propias. Los avisos a
--      otros los crean notify_custody_signed y request_custody_signature.
--   2. guard_client_ticket_update: ya no permite cambiar el estado VALIDADO <-> LIQUIDADO
--      desde la app; lo hace set_owner_prize_collected.
-- =============================================================================

drop policy if exists "notifications_insert" on public.notifications;
create policy "notifications_insert" on public.notifications
  for insert to authenticated
  with check (user_id = auth.uid());

create or replace function public.guard_client_ticket_update()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
begin
  -- Escrituras del servidor (RPC SECURITY DEFINER, triggers, service_role): sin cambios
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if (to_jsonb(NEW) - array['notes', 'updated_at'])
     is distinct from (to_jsonb(OLD) - array['notes', 'updated_at']) then
    raise exception 'Desde la app solo se pueden modificar las notas del décimo; el resto de datos los gestiona el servidor'
      using errcode = '42501';
  end if;

  return NEW;
end;
$function$;

revoke all on function public.guard_client_ticket_update() from public, anon, authenticated;

-- =============================================================================
-- ROLLBACK:
-- DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
-- CREATE POLICY "notifications_insert" ON public.notifications FOR INSERT TO authenticated
--   WITH CHECK (((user_id = auth.uid()) OR ((type = ANY (ARRAY['CUSTODY_CERTIFIED'::text, 'CUSTODY_SIGN_REQUEST'::text]))
--     AND is_user_related_to_ticket(ticket_id, auth.uid()) AND is_user_related_to_ticket(ticket_id, user_id))));
-- CREATE OR REPLACE FUNCTION public.guard_client_ticket_update()
--  RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'auth'
-- AS $function$
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--   if (to_jsonb(NEW) - array['notes', 'updated_at', 'status'])
--      is distinct from (to_jsonb(OLD) - array['notes', 'updated_at', 'status']) then
--     raise exception 'Desde la app solo se pueden modificar las notas del décimo; el resto de datos los gestiona el servidor'
--       using errcode = '42501';
--   end if;
--   if NEW.status is distinct from OLD.status then
--     if not (
--       OLD.status in ('VALIDADO', 'LIQUIDADO')
--       and NEW.status in ('VALIDADO', 'LIQUIDADO')
--       and coalesce(OLD.prize_amount_cents, 0) > 0
--     ) then
--       raise exception 'El estado del décimo solo lo cambia el servidor' using errcode = '42501';
--     end if;
--   end if;
--   return NEW;
-- end;
-- $function$;
-- No se borran datos.
-- =============================================================================
