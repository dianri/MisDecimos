-- v1.39.2: borrado de décimos con verificación en servidor.
-- Hasta ahora la app borraba con `delete from tickets` y la política RLS `tickets_delete`
-- descartaba en silencio (0 filas, sin error) los décimos con participaciones aceptadas, así que
-- la app mostraba «Décimo eliminado» sin haberlo eliminado. Esta RPC comprueba las reglas,
-- devuelve un mensaje claro y confirma que el décimo se ha borrado.
--   · Solo el propietario; nunca un décimo liquidado.
--   · Con participaciones aceptadas de otras personas: no se puede eliminar.
--   · Desde Archivados (p_from_archive): tampoco con invitaciones sin reclamar
--     («Los décimos compartidos no se pueden eliminar de archivados»).
-- Los triggers existentes (custodia certificada, auditoría TICKET_DELETED) siguen actuando.

create or replace function public.delete_own_ticket(p_ticket_id uuid, p_from_archive boolean default false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_ticket record;
  v_accepted int;
  v_pending int;
  v_deleted int;
begin
  if v_user_id is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;

  select id, owner_id, status into v_ticket from public.tickets where id = p_ticket_id;
  if not found then
    raise exception 'El décimo no existe o ya se ha eliminado.';
  end if;
  if v_ticket.owner_id <> v_user_id then
    raise exception 'Solo el propietario del décimo puede eliminarlo.' using errcode = '42501';
  end if;
  if upper(coalesce(v_ticket.status, '')) = 'LIQUIDADO' then
    raise exception 'No puedes eliminar este décimo porque el sorteo ya está liquidado.';
  end if;

  select count(*) into v_accepted
  from public.ownership_shares
  where ticket_id = p_ticket_id and user_id <> v_user_id and status = 'ACEPTADA';

  select count(*) into v_pending
  from public.pending_invites
  where ticket_id = p_ticket_id and status = 'PENDIENTE';

  if p_from_archive and (v_accepted > 0 or v_pending > 0) then
    raise exception 'Los décimos compartidos no se pueden eliminar de archivados.';
  end if;

  if v_accepted = 1 then
    raise exception 'No puedes eliminar este décimo porque tiene 1 participación aceptada. Para eliminarlo, el partícipe debe renunciar antes a su participación.';
  elsif v_accepted > 1 then
    raise exception 'No puedes eliminar este décimo porque tiene % participaciones aceptadas. Para eliminarlo, los partícipes deben renunciar antes a sus participaciones.', v_accepted;
  end if;

  delete from public.tickets where id = p_ticket_id;
  get diagnostics v_deleted = row_count;
  if v_deleted <> 1 then
    raise exception 'No se ha podido eliminar el décimo.';
  end if;
end;
$function$;

revoke execute on function public.delete_own_ticket(uuid, boolean) from public, anon;
grant execute on function public.delete_own_ticket(uuid, boolean) to authenticated;

-- ROLLBACK:
-- drop function if exists public.delete_own_ticket(uuid, boolean);
-- (No borra datos: la política tickets_delete no se ha tocado.)
