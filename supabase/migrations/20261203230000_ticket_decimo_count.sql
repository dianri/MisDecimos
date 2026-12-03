-- Varios décimos del mismo número en un único registro (v1.20.0).
-- tickets.decimo_count (1-10, fijo tras el alta; protegido por guard_client_ticket_update,
-- que solo deja cambiar las notas). ticket_price pasa a ser el importe total (20 € x N),
-- así que cuotas, PDF y firmas no cambian. El premio total lo calcula check-prizes
-- (premio por décimo x decimo_count) y record_ticket_prize_check solo adapta los textos.
-- Los décimos existentes quedan con decimo_count = 1 (sin cambios).

alter table public.tickets
  add column if not exists decimo_count smallint not null default 1;

alter table public.tickets
  add constraint tickets_decimo_count_range check (decimo_count between 1 and 10);

comment on column public.tickets.decimo_count is
  'Número de décimos del mismo número registrados juntos (1-10). ticket_price y prize_amount_cents son totales.';

-- create_ticket: nuevo parámetro p_decimo_count (por defecto 1)
drop function if exists public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text);

CREATE OR REPLACE FUNCTION public.create_ticket(p_number character varying, p_serie character varying DEFAULT NULL::character varying, p_fraccion character varying DEFAULT NULL::character varying, p_draw_type text DEFAULT 'NAVIDAD'::text, p_draw_name text DEFAULT 'Sorteo Extraordinario de Navidad'::text, p_draw_date date DEFAULT CURRENT_DATE, p_ticket_price numeric DEFAULT 20.00, p_barcode_raw text DEFAULT NULL::text, p_template_id uuid DEFAULT NULL::uuid, p_origin text DEFAULT 'MANUAL'::text, p_decimo_count integer DEFAULT 1)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_ticket_id uuid;
  v_count integer := coalesce(p_decimo_count, 1);
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado: se requiere inicio de sesión para registrar un décimo';
  end if;

  -- Varios décimos del mismo número (v1.20.0): de 1 a 10, fijos tras el alta
  if v_count < 1 or v_count > 10 then
    raise exception 'La cantidad de décimos debe estar entre 1 y 10'
      using errcode = '22023';
  end if;

  -- Asegurar perfil
  insert into public.profiles (id, display_name, email)
  values (v_user_id, 'Usuario', coalesce(auth.jwt()->>'email', 'usuario@misdecimos.com'))
  on conflict (id) do nothing;

  -- Insertar décimo
  insert into public.tickets (
    owner_id, number, serie, fraccion, draw_type, draw_name, draw_date,
    ticket_price, barcode_raw, template_id, status, origin, decimo_count
  ) values (
    v_user_id, p_number, p_serie, p_fraccion, p_draw_type, p_draw_name, p_draw_date,
    round(p_ticket_price * v_count, 2), p_barcode_raw, p_template_id, 'PENDIENTE', p_origin, v_count
  ) returning id into v_ticket_id;

  -- Cuota inicial 100% propietario
  insert into public.ownership_shares (
    ticket_id, user_id, percentage, role, status
  ) values (
    v_ticket_id, v_user_id, 100.00, 'PROPIETARIO', 'ACEPTADA'
  );

  -- Auditoría inmutable de creación
  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    v_ticket_id, v_user_id, 'DECIMO_CREADO', 100.00,
    jsonb_build_object('origin', p_origin, 'number', p_number, 'draw_type', p_draw_type, 'decimo_count', v_count)
  );

  if p_origin = 'BARCODE_GS1' and p_barcode_raw is not null then
    insert into public.audit_events (ticket_id, actor_id, action, metadata)
    values (v_ticket_id, v_user_id, 'ESCANEO_CODIGO_BARRAS', jsonb_build_object('barcode_raw', p_barcode_raw));
  end if;

  -- Notificación
  insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
  values (
    v_user_id, v_ticket_id, 'TICKET_CREATED',
    case when v_count > 1 then 'Décimos registrados' else 'Décimo registrado' end,
    case when v_count > 1
      then 'Has registrado ' || v_count || ' décimos del número ' || p_number || ' para ' || p_draw_name
      else 'Has registrado el décimo número ' || p_number || ' para ' || p_draw_name
    end,
    '/billetes/' || v_ticket_id
  );

  return v_ticket_id;
end;
$function$;


revoke all on function public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text, integer) from public, anon;
grant execute on function public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text, integer) to authenticated, service_role;

-- record_ticket_prize_check: textos en plural cuando hay varios décimos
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
  v_count integer;
  v_subject text;
  v_subject_lc text;
  v_plural boolean;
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

  -- Varios décimos del mismo número (v1.20.0): los textos van en plural
  v_count := greatest(1, coalesce(v_ticket.decimo_count, 1));
  v_plural := v_count > 1;
  v_subject := case when v_plural then 'Los ' || v_count || ' décimos del Nº ' else 'El décimo Nº ' end || v_ticket.number;
  v_subject_lc := case when v_plural then 'los ' || v_count || ' décimos del Nº ' else 'el décimo Nº ' end || v_ticket.number;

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
        when p_prize_amount_cents > 0 then case when v_plural then '¡Décimos premiados!' else '¡Décimo premiado!' end
        when v_is_correction then case when v_plural then 'Corrección: décimos sin premio' else 'Corrección: décimo sin premio' end
        else case when v_plural then 'Décimos sin premio' else 'Décimo sin premio' end
      end,
      case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
      case
        when p_prize_amount_cents > 0 then
          case
            when v_is_correction then
              'Resultado actualizado: ' || v_subject_lc || case when v_plural then ' han obtenido' else ' ha obtenido' end || ' un premio de ' ||
                v_prize_txt || ' € (antes ' || v_prev_txt || ' €).'
            else
              v_subject || case when v_plural then ' han obtenido' else ' ha obtenido' end || ' un premio de ' || v_prize_txt || ' €.'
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
          'Tras una nueva comprobación, ' || v_subject_lc ||
            case when v_plural then ' no tienen premio' else ' no tiene premio' end ||
            '. El resultado anterior (' || v_prev_txt || ' €) queda anulado.'
        else
          v_subject || case when v_plural then ' se han comprobado y no han obtenido premio.' else ' se ha comprobado y no ha obtenido premio.' end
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


-- ROLLBACK:
-- (Borra la columna decimo_count: los registros con varios décimos quedarían como uno solo
--  con ticket_price y premio totales. Revisarlos antes de revertir.)
-- drop function if exists public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text, integer);
-- CREATE OR REPLACE FUNCTION public.create_ticket(p_number character varying, p_serie character varying DEFAULT NULL::character varying, p_fraccion character varying DEFAULT NULL::character varying, p_draw_type text DEFAULT 'NAVIDAD'::text, p_draw_name text DEFAULT 'Sorteo Extraordinario de Navidad'::text, p_draw_date date DEFAULT CURRENT_DATE, p_ticket_price numeric DEFAULT 20.00, p_barcode_raw text DEFAULT NULL::text, p_template_id uuid DEFAULT NULL::uuid, p_origin text DEFAULT 'MANUAL'::text)
--  RETURNS uuid
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_ticket_id uuid;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado: se requiere inicio de sesión para registrar un décimo';
--   end if;
--
--   -- Asegurar perfil
--   insert into public.profiles (id, display_name, email)
--   values (v_user_id, 'Usuario', coalesce(auth.jwt()->>'email', 'usuario@misdecimos.com'))
--   on conflict (id) do nothing;
--
--   -- Insertar décimo
--   insert into public.tickets (
--     owner_id, number, serie, fraccion, draw_type, draw_name, draw_date,
--     ticket_price, barcode_raw, template_id, status, origin
--   ) values (
--     v_user_id, p_number, p_serie, p_fraccion, p_draw_type, p_draw_name, p_draw_date,
--     p_ticket_price, p_barcode_raw, p_template_id, 'PENDIENTE', p_origin
--   ) returning id into v_ticket_id;
--
--   -- Cuota inicial 100% propietario
--   insert into public.ownership_shares (
--     ticket_id, user_id, percentage, role, status
--   ) values (
--     v_ticket_id, v_user_id, 100.00, 'PROPIETARIO', 'ACEPTADA'
--   );
--
--   -- Auditoría inmutable de creación
--   insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
--   values (
--     v_ticket_id, v_user_id, 'DECIMO_CREADO', 100.00,
--     jsonb_build_object('origin', p_origin, 'number', p_number, 'draw_type', p_draw_type)
--   );
--
--   if p_origin = 'BARCODE_GS1' and p_barcode_raw is not null then
--     insert into public.audit_events (ticket_id, actor_id, action, metadata)
--     values (v_ticket_id, v_user_id, 'ESCANEO_CODIGO_BARRAS', jsonb_build_object('barcode_raw', p_barcode_raw));
--   end if;
--
--   -- Notificación
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--   values (
--     v_user_id, v_ticket_id, 'TICKET_CREATED',
--     'Décimo registrado',
--     'Has registrado el décimo número ' || p_number || ' para ' || p_draw_name,
--     '/billetes/' || v_ticket_id
--   );
--
--   return v_ticket_id;
-- end;
-- $function$;
-- revoke all on function public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text) from public, anon;
-- grant execute on function public.create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text) to authenticated, service_role;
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
--   v_is_simulation boolean := coalesce(p_check_source, '') = 'simulacion';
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
--       case when v_is_simulation then '🧪 Simulación: ' else '' end ||
--       case
--         when p_prize_amount_cents > 0 then '¡Décimo premiado!'
--         when v_is_correction then 'Corrección: décimo sin premio'
--         else 'Décimo sin premio'
--       end,
--       case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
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
--         'checked_by', p_checked_by,
--         'simulated', v_is_simulation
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
-- alter table public.tickets drop constraint if exists tickets_decimo_count_range;
-- alter table public.tickets drop column if exists decimo_count;
