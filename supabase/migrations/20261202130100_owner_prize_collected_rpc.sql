-- =============================================================================
-- Migración: 20261202130100_owner_prize_collected_rpc.sql
-- Propósito:
--   «Marcar cobrado» del depositario deja de escribir directamente en
--   ownership_shares/tickets desde el cliente. La RPC set_owner_prize_collected:
--     - Verifica que quien llama es el depositario y que el décimo tiene premio.
--     - Marca o desmarca el cobro de la participación propia.
--     - Si no hay terceros (participaciones aceptadas ni invitaciones pendientes),
--       pasa el décimo a LIQUIDADO (o lo devuelve a VALIDADO al desmarcar); con
--       terceros, al desmarcar devuelve LIQUIDADO a VALIDADO. Misma lógica que
--       tenía el cliente.
--     - Registra COBRO_PREMIO_CONFIRMADO / COBRO_PREMIO_DESMARCADO en audit_events.
-- =============================================================================

create or replace function public.set_owner_prize_collected(p_ticket_id uuid, p_collected boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_ticket record;
  v_has_third_parties boolean;
  v_new_status text;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  if p_collected is null then
    raise exception 'Falta indicar si el premio está cobrado';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  if v_ticket.owner_id <> v_uid then
    raise exception 'Solo el depositario puede marcar el cobro de su parte';
  end if;

  if coalesce(v_ticket.prize_amount_cents, 0) <= 0 then
    raise exception 'El décimo no tiene premio que cobrar';
  end if;

  update public.ownership_shares
  set
    prize_paid_confirmed = p_collected,
    prize_paid_confirmed_at = case when p_collected then now() else null end,
    updated_at = now()
  where ticket_id = p_ticket_id
    and user_id = v_uid
    and status = 'ACEPTADA';

  select
    exists (
      select 1 from public.ownership_shares
      where ticket_id = p_ticket_id and status = 'ACEPTADA' and user_id <> v_uid and percentage > 0
    )
    or exists (
      select 1 from public.pending_invites
      where ticket_id = p_ticket_id and status = 'PENDIENTE'
    )
  into v_has_third_parties;

  v_new_status := v_ticket.status;
  if not v_has_third_parties then
    v_new_status := case when p_collected then 'LIQUIDADO' else 'VALIDADO' end;
  elsif not p_collected and v_ticket.status = 'LIQUIDADO' then
    v_new_status := 'VALIDADO';
  end if;

  if v_new_status is distinct from v_ticket.status then
    update public.tickets set status = v_new_status, updated_at = now() where id = p_ticket_id;
  end if;

  insert into public.audit_events (ticket_id, actor_id, action, metadata)
  values (
    p_ticket_id,
    v_uid,
    case when p_collected then 'COBRO_PREMIO_CONFIRMADO' else 'COBRO_PREMIO_DESMARCADO' end,
    jsonb_build_object(
      'role', 'PROPIETARIO',
      'prize_amount_cents', v_ticket.prize_amount_cents,
      'previous_status', v_ticket.status,
      'ticket_status', v_new_status,
      'has_third_parties', v_has_third_parties
    )
  );

  return jsonb_build_object(
    'success', true,
    'collected', p_collected,
    'status', v_new_status,
    'has_third_parties', v_has_third_parties
  );
end;
$function$;

revoke all on function public.set_owner_prize_collected(uuid, boolean) from public, anon;
grant execute on function public.set_owner_prize_collected(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';

-- =============================================================================
-- ROLLBACK:
-- (Antes, volver a la versión anterior del cliente, que escribía directamente.)
-- DROP FUNCTION IF EXISTS public.set_owner_prize_collected(uuid, boolean);
-- NOTIFY pgrst, 'reload schema';
-- No se borran datos: los registros de auditoría creados permanecen.
-- =============================================================================
