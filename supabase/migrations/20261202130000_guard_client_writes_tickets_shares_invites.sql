-- =============================================================================
-- Migración: 20261202130000_guard_client_writes_tickets_shares_invites.sql
-- Propósito (corrección de seguridad):
--   Las políticas RLS permitían escrituras directas desde la API que se saltan
--   las reglas de negocio:
--     - El depositario podía cambiar importe del premio, estado, número o su
--       porcentaje (reparto > 100 %).
--     - Un partícipe podía subirse su porcentaje o marcar cobros ajenos.
--     - Cualquier usuario podía añadirse una participación en un décimo ajeno.
--     - El depositario podía crear invitaciones que desbordaban el 100 %.
--   Toda esa lógica ya vive en RPC SECURITY DEFINER (create_ticket, reparto,
--   invitaciones, renuncias, premios y cobros), que no dependen de estas
--   políticas porque se ejecutan como postgres (BYPASSRLS).
--
--   1. Se eliminan las políticas de INSERT/DELETE que la app no usa.
--   2. Se añaden guardas BEFORE UPDATE con lista blanca de columnas para las
--      escrituras directas que la app sí hace:
--        tickets           -> notes (y transitorio: estado VALIDADO <-> LIQUIDADO
--                             con premio, para apps sin actualizar)
--        ownership_shares  -> custom_label, shared_at y, solo en la participación
--                             propia, prize_paid_confirmed(_at)
--        pending_invites   -> custom_label, shared_at
--      Cualquier columna nueva queda protegida por defecto.
--   Las guardas retornan de inmediato cuando quien escribe no es un rol de la
--   API (RPC SECURITY DEFINER, triggers del servidor, service_role).
-- =============================================================================

-- 1. Políticas sin uso legítimo desde la app
drop policy if exists "ownership_shares_insert" on public.ownership_shares;
drop policy if exists "ownership_shares_delete" on public.ownership_shares;
drop policy if exists "pending_invites_insert" on public.pending_invites;
drop policy if exists "pending_invites_delete" on public.pending_invites;
drop policy if exists "tickets_insert" on public.tickets;

-- 2. Guardas de columnas (SECURITY INVOKER: current_user refleja quién escribe)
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

  if (to_jsonb(NEW) - array['notes', 'updated_at', 'status'])
     is distinct from (to_jsonb(OLD) - array['notes', 'updated_at', 'status']) then
    raise exception 'Desde la app solo se pueden modificar las notas del décimo; el resto de datos los gestiona el servidor'
      using errcode = '42501';
  end if;

  if NEW.status is distinct from OLD.status then
    -- TRANSITORIO: apps sin actualizar marcan o desmarcan el cobro del depositario
    -- cambiando el estado. Retirar junto con el permiso transitorio de notificaciones.
    if not (
      OLD.status in ('VALIDADO', 'LIQUIDADO')
      and NEW.status in ('VALIDADO', 'LIQUIDADO')
      and coalesce(OLD.prize_amount_cents, 0) > 0
    ) then
      raise exception 'El estado del décimo solo lo cambia el servidor' using errcode = '42501';
    end if;
  end if;

  return NEW;
end;
$function$;

create or replace function public.guard_client_share_update()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_allowed text[] := array['custom_label', 'shared_at', 'updated_at'];
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  -- Cada usuario puede marcar o desmarcar el cobro de SU propia participación
  if OLD.user_id = auth.uid() then
    v_allowed := v_allowed || array['prize_paid_confirmed', 'prize_paid_confirmed_at'];
  end if;

  if (to_jsonb(NEW) - v_allowed) is distinct from (to_jsonb(OLD) - v_allowed) then
    raise exception 'Desde la app solo se puede cambiar el nombre de la participación o su marca de enviada; porcentajes, estados y cobros los gestiona el servidor'
      using errcode = '42501';
  end if;

  return NEW;
end;
$function$;

create or replace function public.guard_client_invite_update()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_allowed text[] := array['custom_label', 'shared_at', 'updated_at'];
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if (to_jsonb(NEW) - v_allowed) is distinct from (to_jsonb(OLD) - v_allowed) then
    raise exception 'Desde la app solo se puede cambiar el nombre de la invitación o su marca de enviada'
      using errcode = '42501';
  end if;

  return NEW;
end;
$function$;

revoke all on function public.guard_client_ticket_update() from public, anon, authenticated;
revoke all on function public.guard_client_share_update() from public, anon, authenticated;
revoke all on function public.guard_client_invite_update() from public, anon, authenticated;

drop trigger if exists trg_guard_client_ticket_update on public.tickets;
create trigger trg_guard_client_ticket_update
  before update on public.tickets
  for each row execute function public.guard_client_ticket_update();

drop trigger if exists trg_guard_client_share_update on public.ownership_shares;
create trigger trg_guard_client_share_update
  before update on public.ownership_shares
  for each row execute function public.guard_client_share_update();

drop trigger if exists trg_guard_client_invite_update on public.pending_invites;
create trigger trg_guard_client_invite_update
  before update on public.pending_invites
  for each row execute function public.guard_client_invite_update();

-- =============================================================================
-- ROLLBACK:
-- DROP TRIGGER IF EXISTS trg_guard_client_ticket_update ON public.tickets;
-- DROP TRIGGER IF EXISTS trg_guard_client_share_update ON public.ownership_shares;
-- DROP TRIGGER IF EXISTS trg_guard_client_invite_update ON public.pending_invites;
-- DROP FUNCTION IF EXISTS public.guard_client_ticket_update();
-- DROP FUNCTION IF EXISTS public.guard_client_share_update();
-- DROP FUNCTION IF EXISTS public.guard_client_invite_update();
-- CREATE POLICY "ownership_shares_insert" ON public.ownership_shares
--   FOR INSERT TO authenticated WITH CHECK ((user_id = auth.uid()) OR is_ticket_owner(ticket_id));
-- CREATE POLICY "ownership_shares_delete" ON public.ownership_shares
--   FOR DELETE TO authenticated USING (is_ticket_owner(ticket_id));
-- CREATE POLICY "pending_invites_insert" ON public.pending_invites
--   FOR INSERT TO authenticated WITH CHECK ((created_by = auth.uid()) OR is_ticket_owner(ticket_id));
-- CREATE POLICY "pending_invites_delete" ON public.pending_invites
--   FOR DELETE TO authenticated USING ((created_by = auth.uid()) OR is_ticket_owner(ticket_id));
-- CREATE POLICY "tickets_insert" ON public.tickets
--   FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
-- No se borran datos.
-- =============================================================================
