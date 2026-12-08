-- v1.39.0 — «Repartir a partes iguales» desde la tarjeta del propietario
--
-- equalize_ticket_shares(p_ticket_id): solo el propietario, con el décimo sin comprobar.
-- Iguala el porcentaje del propietario (si participa, es decir, tiene al menos 0,10 %), de las
-- participaciones aceptadas y de las invitaciones pendientes. Partes truncadas a centésimas y
-- el resto al propietario (como create_equal_split_participations desde la v1.38.0).
-- Avisa a cada partícipe cuyo porcentaje cambia (SHARE_INCREASED / SHARE_DECREASED) y deja
-- REPARTO_IGUALADO en la auditoría. No obliga a volver a firmar (regla v1.36.0).

create or replace function public.equalize_ticket_shares(p_ticket_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_ticket record;
  v_owner record;
  v_others_count int;
  v_others_sum numeric(6,2);
  v_others_min numeric(5,2);
  v_others_max numeric(5,2);
  v_owner_in boolean;
  v_pool numeric(6,2);
  v_recipients int;
  v_each numeric(5,2);
  v_owner_new numeric(5,2);
  v_share record;
  v_fmt_new text;
begin
  if v_user_id is null then
    raise exception 'No autenticado: inicia sesión para repartir el décimo';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found or v_ticket.owner_id <> v_user_id then
    raise exception 'Solo el propietario puede repartir el décimo' using errcode = '42501';
  end if;

  if public.is_ticket_sharing_closed(p_ticket_id) then
    raise exception 'Este décimo ya se ha comprobado: ya no se puede cambiar el reparto';
  end if;

  select * into v_owner from public.ownership_shares
  where ticket_id = p_ticket_id and user_id = v_user_id and role = 'PROPIETARIO'
  for update;
  if not found then
    raise exception 'No se encontró la cuota del propietario';
  end if;

  perform 1 from public.ownership_shares
  where ticket_id = p_ticket_id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
  for update;
  perform 1 from public.pending_invites
  where ticket_id = p_ticket_id and status = 'PENDIENTE'
  for update;

  select count(*), coalesce(sum(pct), 0), min(pct), max(pct)
  into v_others_count, v_others_sum, v_others_min, v_others_max
  from (
    select percentage as pct from public.ownership_shares
    where ticket_id = p_ticket_id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
    union all
    select percentage from public.pending_invites
    where ticket_id = p_ticket_id and status = 'PENDIENTE'
  ) s;

  if v_others_count = 0 then
    raise exception 'Este décimo no tiene participaciones que igualar';
  end if;

  v_owner_in := v_owner.percentage >= 0.10;
  v_pool := v_owner.percentage + v_others_sum;
  v_recipients := v_others_count + (case when v_owner_in then 1 else 0 end);
  v_each := trunc(v_pool / v_recipients, 2);
  v_owner_new := v_pool - v_each * v_others_count;

  if v_others_min = v_others_max and v_others_min = v_each and v_owner.percentage = v_owner_new then
    raise exception 'El reparto ya es a partes iguales';
  end if;

  v_fmt_new := regexp_replace(trim(to_char(v_each, 'FM990.99')), '\.$', '');

  for v_share in
    select id, user_id, percentage from public.ownership_shares
    where ticket_id = p_ticket_id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
  loop
    if v_share.percentage <> v_each then
      update public.ownership_shares set percentage = v_each, updated_at = now() where id = v_share.id;
      insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
      values (
        v_share.user_id, p_ticket_id,
        case when v_each > v_share.percentage then 'SHARE_INCREASED' else 'SHARE_DECREASED' end,
        case when v_each > v_share.percentage then 'Tu participación ha aumentado' else 'Tu participación ha cambiado' end,
        'El propietario del décimo ' || v_ticket.number || ' lo ha repartido a partes iguales: ahora tienes el '
          || v_fmt_new || '%.',
        '/billete/' || p_ticket_id
      );
    end if;
  end loop;

  update public.pending_invites
  set percentage = v_each, updated_at = now()
  where ticket_id = p_ticket_id and status = 'PENDIENTE';

  update public.ownership_shares
  set percentage = v_owner_new, updated_at = now()
  where id = v_owner.id;

  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    p_ticket_id, v_user_id, 'REPARTO_IGUALADO', v_pool,
    jsonb_build_object(
      'each_percentage', v_each,
      'recipients', v_recipients,
      'owner_included', v_owner_in,
      'owner_before', v_owner.percentage,
      'owner_after', v_owner_new
    )
  );

  return jsonb_build_object('each_percentage', v_each, 'owner_percentage', v_owner_new, 'recipients', v_recipients);
end;
$function$;

revoke execute on function public.equalize_ticket_shares(uuid) from public, anon;
grant execute on function public.equalize_ticket_shares(uuid) to authenticated;

-- ROLLBACK:
-- (No borra datos: los porcentajes igualados y los eventos REPARTO_IGUALADO se conservan.)
-- drop function if exists public.equalize_ticket_shares(uuid);
