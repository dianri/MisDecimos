-- v1.18.3 · Los avisos de una simulación de premio se marcan como simulación.
--
-- record_ticket_prize_check (versión de 5 argumentos, la que usa check-prizes con service_role)
-- sigue avisando a todos los partícipes cuando el depositario simula un premio, pero si la
-- fuente es 'simulacion' el título empieza por «🧪 Simulación: », el texto por
-- «SIMULACIÓN, no es un premio real. » y metadata.simulated = true. El push usa el mismo
-- título y texto. El resto de comprobaciones (El País, histórico, respaldo) no cambia.

CREATE OR REPLACE FUNCTION public.record_ticket_prize_check(p_ticket_id uuid, p_prize_amount_cents bigint, p_check_source text, p_list_status text, p_checked_by uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_ticket record;
  v_is_authorized boolean := false;
  v_new_status text;
  v_shares_breakdown jsonb;
  v_was_checked boolean;
  v_prev_amount bigint;
  v_result_changed boolean;
  v_is_correction boolean;
  v_prize_txt text;
  v_prev_txt text;
  v_notified integer := 0;
  v_others_cents bigint := 0;
  v_all_bp bigint := 0;
  v_owner_cents bigint := 0;
  v_is_simulation boolean := coalesce(p_check_source, '') = 'simulacion';
begin
  if p_checked_by is null then
    raise exception 'Falta el usuario que realiza la comprobación';
  end if;

  if p_prize_amount_cents is null or p_prize_amount_cents < 0 then
    raise exception 'Importe de premio no válido';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  if v_ticket.owner_id = p_checked_by then
    v_is_authorized := true;
  else
    select exists (
      select 1 from public.ownership_shares
      where ticket_id = p_ticket_id and user_id = p_checked_by and status = 'ACEPTADA'
    ) into v_is_authorized;
  end if;

  if not v_is_authorized then
    raise exception 'No tienes permisos para registrar la comprobación de este décimo';
  end if;

  v_was_checked := v_ticket.last_checked_at is not null;
  v_prev_amount := coalesce(v_ticket.prize_amount_cents, 0);
  v_result_changed := (not v_was_checked) or v_prev_amount <> p_prize_amount_cents;
  v_is_correction := v_was_checked and v_prev_amount > 0 and v_prev_amount <> p_prize_amount_cents;

  v_new_status := v_ticket.status;
  if v_ticket.status = 'PENDIENTE' then
    v_new_status := 'VALIDADO';
  end if;

  update public.tickets
  set
    prize_amount_cents = p_prize_amount_cents,
    last_checked_at = now(),
    check_source = p_check_source,
    status = v_new_status,
    updated_at = now()
  where id = p_ticket_id;

  select
    coalesce(sum(floor(p_prize_amount_cents * round(x.pct * 100) / 10000)), 0),
    coalesce(sum(round(x.pct * 100)), 0)
  into v_others_cents, v_all_bp
  from (
    select s.percentage as pct
    from public.ownership_shares s
    where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0
      and s.user_id is distinct from v_ticket.owner_id
    union all
    select i.percentage
    from public.pending_invites i
    where i.ticket_id = p_ticket_id and i.status = 'PENDIENTE'
  ) x;

  v_all_bp := least(
    10000,
    v_all_bp + coalesce((
      select sum(round(s.percentage * 100))
      from public.ownership_shares s
      where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0
        and s.user_id = v_ticket.owner_id
    ), 0)
  );
  v_owner_cents := greatest(0, round(p_prize_amount_cents * v_all_bp / 10000.0)::bigint - v_others_cents);

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', s.user_id,
        'role', s.role,
        'percentage', s.percentage,
        'proportional_prize_cents',
          case
            when s.user_id = v_ticket.owner_id then v_owner_cents
            else floor(p_prize_amount_cents * round(s.percentage * 100) / 10000)
          end
      )
    ),
    '[]'::jsonb
  )
  into v_shares_breakdown
  from public.ownership_shares s
  where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0;

  insert into public.audit_events (ticket_id, actor_id, action, metadata)
  values (
    p_ticket_id,
    p_checked_by,
    'PREMIO_COMPROBADO',
    jsonb_build_object(
      'prize_amount_cents', p_prize_amount_cents,
      'previous_prize_cents', case when v_was_checked then v_prev_amount else null end,
      'result_changed', v_result_changed,
      'check_source', p_check_source,
      'list_status', p_list_status,
      'shares_breakdown', v_shares_breakdown,
      'checked_at', now()
    )
  );

  if v_result_changed then
    v_prize_txt := translate(to_char(p_prize_amount_cents / 100.0, 'FM999G999G990D00'), ',.', '.,');
    v_prev_txt := translate(to_char(v_prev_amount / 100.0, 'FM999G999G990D00'), ',.', '.,');

    with recipients as (
      select r.user_id, sum(r.percentage) as percentage
      from (
        select s.user_id, s.percentage
        from public.ownership_shares s
        where s.ticket_id = p_ticket_id
          and s.status = 'ACEPTADA'
          and s.percentage > 0
          and s.user_id is not null
        union all
        select v_ticket.owner_id, 0::numeric
        union all
        select p_checked_by, 0::numeric
      ) r
      where r.user_id is not null
      group by r.user_id
    )
    insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
    select
      rc.user_id,
      p_ticket_id,
      case when p_prize_amount_cents > 0 then 'PRIZE_WON' else 'PRIZE_CHECKED' end,
      case when v_is_simulation then '🧪 Simulación: ' else '' end ||
      case
        when p_prize_amount_cents > 0 then '¡Décimo premiado!'
        when v_is_correction then 'Corrección: décimo sin premio'
        else 'Décimo sin premio'
      end,
      case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
      case
        when p_prize_amount_cents > 0 then
          case
            when v_is_correction then
              'Resultado actualizado: el décimo Nº ' || v_ticket.number || ' ha obtenido un premio de ' ||
                v_prize_txt || ' € (antes ' || v_prev_txt || ' €).'
            else
              'El décimo Nº ' || v_ticket.number || ' ha obtenido un premio de ' || v_prize_txt || ' €.'
          end ||
          case
            when rc.percentage > 0 then
              ' Tu parte (' || rc.percentage || '%) asciende a ' ||
                translate(to_char(
                  (case
                    when rc.user_id = v_ticket.owner_id then v_owner_cents
                    else floor(p_prize_amount_cents * round(rc.percentage * 100) / 10000)
                  end) / 100.0,
                  'FM999G999G990D00'), ',.', '.,') || ' €.'
            else ''
          end
        when v_is_correction then
          'Tras una nueva comprobación, el décimo Nº ' || v_ticket.number ||
            ' no tiene premio. El resultado anterior (' || v_prev_txt || ' €) queda anulado.'
        else
          'El décimo Nº ' || v_ticket.number || ' se ha comprobado y no ha obtenido premio.'
      end,
      '/billete/' || p_ticket_id,
      jsonb_build_object(
        'ticket_id', p_ticket_id,
        'prize_amount_cents', p_prize_amount_cents,
        'previous_prize_cents', case when v_was_checked then v_prev_amount else null end,
        'is_correction', v_is_correction,
        'percentage', rc.percentage,
        'proportional_prize_cents',
          case
            when rc.percentage <= 0 then 0
            when rc.user_id = v_ticket.owner_id then v_owner_cents
            else floor(p_prize_amount_cents * round(rc.percentage * 100) / 10000)
          end,
        'check_source', p_check_source,
        'checked_by', p_checked_by,
        'simulated', v_is_simulation
      )
    from recipients rc;

    get diagnostics v_notified = row_count;
  end if;

  return jsonb_build_object(
    'success', true,
    'ticket_id', p_ticket_id,
    'prize_amount_cents', p_prize_amount_cents,
    'status', v_new_status,
    'check_source', p_check_source,
    'list_status', p_list_status,
    'last_checked_at', now(),
    'shares_breakdown', v_shares_breakdown,
    'result_changed', v_result_changed,
    'notified_users', v_notified
  );
end;
$function$;

-- ROLLBACK: (no borra datos; los avisos ya creados conservan su texto)
-- CREATE OR REPLACE FUNCTION public.record_ticket_prize_check(p_ticket_id uuid, p_prize_amount_cents bigint, p_check_source text, p_list_status text, p_checked_by uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_ticket record;
--   v_is_authorized boolean := false;
--   v_new_status text;
--   v_shares_breakdown jsonb;
--   v_was_checked boolean;
--   v_prev_amount bigint;
--   v_result_changed boolean;
--   v_is_correction boolean;
--   v_prize_txt text;
--   v_prev_txt text;
--   v_notified integer := 0;
--   v_others_cents bigint := 0;
--   v_all_bp bigint := 0;
--   v_owner_cents bigint := 0;
-- begin
--   if p_checked_by is null then
--     raise exception 'Falta el usuario que realiza la comprobación';
--   end if;
--
--   if p_prize_amount_cents is null or p_prize_amount_cents < 0 then
--     raise exception 'Importe de premio no válido';
--   end if;
--
--   select * into v_ticket from public.tickets where id = p_ticket_id for update;
--   if not found then
--     raise exception 'Décimo no encontrado';
--   end if;
--
--   if v_ticket.owner_id = p_checked_by then
--     v_is_authorized := true;
--   else
--     select exists (
--       select 1 from public.ownership_shares
--       where ticket_id = p_ticket_id and user_id = p_checked_by and status = 'ACEPTADA'
--     ) into v_is_authorized;
--   end if;
--
--   if not v_is_authorized then
--     raise exception 'No tienes permisos para registrar la comprobación de este décimo';
--   end if;
--
--   v_was_checked := v_ticket.last_checked_at is not null;
--   v_prev_amount := coalesce(v_ticket.prize_amount_cents, 0);
--   v_result_changed := (not v_was_checked) or v_prev_amount <> p_prize_amount_cents;
--   v_is_correction := v_was_checked and v_prev_amount > 0 and v_prev_amount <> p_prize_amount_cents;
--
--   v_new_status := v_ticket.status;
--   if v_ticket.status = 'PENDIENTE' then
--     v_new_status := 'VALIDADO';
--   end if;
--
--   update public.tickets
--   set
--     prize_amount_cents = p_prize_amount_cents,
--     last_checked_at = now(),
--     check_source = p_check_source,
--     status = v_new_status,
--     updated_at = now()
--   where id = p_ticket_id;
--
--   select
--     coalesce(sum(floor(p_prize_amount_cents * round(x.pct * 100) / 10000)), 0),
--     coalesce(sum(round(x.pct * 100)), 0)
--   into v_others_cents, v_all_bp
--   from (
--     select s.percentage as pct
--     from public.ownership_shares s
--     where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0
--       and s.user_id is distinct from v_ticket.owner_id
--     union all
--     select i.percentage
--     from public.pending_invites i
--     where i.ticket_id = p_ticket_id and i.status = 'PENDIENTE'
--   ) x;
--
--   v_all_bp := least(
--     10000,
--     v_all_bp + coalesce((
--       select sum(round(s.percentage * 100))
--       from public.ownership_shares s
--       where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0
--         and s.user_id = v_ticket.owner_id
--     ), 0)
--   );
--   v_owner_cents := greatest(0, round(p_prize_amount_cents * v_all_bp / 10000.0)::bigint - v_others_cents);
--
--   select coalesce(
--     jsonb_agg(
--       jsonb_build_object(
--         'user_id', s.user_id,
--         'role', s.role,
--         'percentage', s.percentage,
--         'proportional_prize_cents',
--           case
--             when s.user_id = v_ticket.owner_id then v_owner_cents
--             else floor(p_prize_amount_cents * round(s.percentage * 100) / 10000)
--           end
--       )
--     ),
--     '[]'::jsonb
--   )
--   into v_shares_breakdown
--   from public.ownership_shares s
--   where s.ticket_id = p_ticket_id and s.status = 'ACEPTADA' and s.percentage > 0;
--
--   insert into public.audit_events (ticket_id, actor_id, action, metadata)
--   values (
--     p_ticket_id,
--     p_checked_by,
--     'PREMIO_COMPROBADO',
--     jsonb_build_object(
--       'prize_amount_cents', p_prize_amount_cents,
--       'previous_prize_cents', case when v_was_checked then v_prev_amount else null end,
--       'result_changed', v_result_changed,
--       'check_source', p_check_source,
--       'list_status', p_list_status,
--       'shares_breakdown', v_shares_breakdown,
--       'checked_at', now()
--     )
--   );
--
--   if v_result_changed then
--     v_prize_txt := translate(to_char(p_prize_amount_cents / 100.0, 'FM999G999G990D00'), ',.', '.,');
--     v_prev_txt := translate(to_char(v_prev_amount / 100.0, 'FM999G999G990D00'), ',.', '.,');
--
--     with recipients as (
--       select r.user_id, sum(r.percentage) as percentage
--       from (
--         select s.user_id, s.percentage
--         from public.ownership_shares s
--         where s.ticket_id = p_ticket_id
--           and s.status = 'ACEPTADA'
--           and s.percentage > 0
--           and s.user_id is not null
--         union all
--         select v_ticket.owner_id, 0::numeric
--         union all
--         select p_checked_by, 0::numeric
--       ) r
--       where r.user_id is not null
--       group by r.user_id
--     )
--     insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
--     select
--       rc.user_id,
--       p_ticket_id,
--       case when p_prize_amount_cents > 0 then 'PRIZE_WON' else 'PRIZE_CHECKED' end,
--       case
--         when p_prize_amount_cents > 0 then '¡Décimo premiado!'
--         when v_is_correction then 'Corrección: décimo sin premio'
--         else 'Décimo sin premio'
--       end,
--       case
--         when p_prize_amount_cents > 0 then
--           case
--             when v_is_correction then
--               'Resultado actualizado: el décimo Nº ' || v_ticket.number || ' ha obtenido un premio de ' ||
--                 v_prize_txt || ' € (antes ' || v_prev_txt || ' €).'
--             else
--               'El décimo Nº ' || v_ticket.number || ' ha obtenido un premio de ' || v_prize_txt || ' €.'
--           end ||
--           case
--             when rc.percentage > 0 then
--               ' Tu parte (' || rc.percentage || '%) asciende a ' ||
--                 translate(to_char(
--                   (case
--                     when rc.user_id = v_ticket.owner_id then v_owner_cents
--                     else floor(p_prize_amount_cents * round(rc.percentage * 100) / 10000)
--                   end) / 100.0,
--                   'FM999G999G990D00'), ',.', '.,') || ' €.'
--             else ''
--           end
--         when v_is_correction then
--           'Tras una nueva comprobación, el décimo Nº ' || v_ticket.number ||
--             ' no tiene premio. El resultado anterior (' || v_prev_txt || ' €) queda anulado.'
--         else
--           'El décimo Nº ' || v_ticket.number || ' se ha comprobado y no ha obtenido premio.'
--       end,
--       '/billete/' || p_ticket_id,
--       jsonb_build_object(
--         'ticket_id', p_ticket_id,
--         'prize_amount_cents', p_prize_amount_cents,
--         'previous_prize_cents', case when v_was_checked then v_prev_amount else null end,
--         'is_correction', v_is_correction,
--         'percentage', rc.percentage,
--         'proportional_prize_cents',
--           case
--             when rc.percentage <= 0 then 0
--             when rc.user_id = v_ticket.owner_id then v_owner_cents
--             else floor(p_prize_amount_cents * round(rc.percentage * 100) / 10000)
--           end,
--         'check_source', p_check_source,
--         'checked_by', p_checked_by
--       )
--     from recipients rc;
--
--     get diagnostics v_notified = row_count;
--   end if;
--
--   return jsonb_build_object(
--     'success', true,
--     'ticket_id', p_ticket_id,
--     'prize_amount_cents', p_prize_amount_cents,
--     'status', v_new_status,
--     'check_source', p_check_source,
--     'list_status', p_list_status,
--     'last_checked_at', now(),
--     'shares_breakdown', v_shares_breakdown,
--     'result_changed', v_result_changed,
--     'notified_users', v_notified
--   );
-- end;
-- $function$;
