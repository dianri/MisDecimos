-- v1.38.0 — Reparto exacto, el resto oculto para el propietario y edición de décimos
--
-- 1. create_equal_split_participations: todas las participaciones reciben el mismo porcentaje
--    truncado a 2 decimales; el resto (como mucho unas centésimas) se lo queda el propietario,
--    participe o no (antes, sin participar, el redondeo podía perder o inventar una centésima).
-- 2. cancel_pending_invite (modo «repartir»): si el décimo está repartido a partes iguales,
--    se recalcula el reparto completo para que no se acumulen centésimas (4 partes → 3 → 2 deja
--    50 % / 50 %, no 50,01 % / 49,99 %). Si el reparto no es igualitario se mantiene la suma
--    incremental anterior.
-- 3. update_ticket_details: el propietario puede editar número, serie, fracción, sorteo, fecha y
--    número de décimos mientras no haya participaciones aceptadas, el décimo no esté firmado ni
--    comprobado. Toda la validación se hace aquí; la lista blanca de guard_client_ticket_update
--    no cambia (la app sigue sin poder escribir esas columnas directamente).

-- ---------------------------------------------------------------------------
-- 1. Reparto inicial a partes iguales
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_equal_split_participations(p_ticket_id uuid, p_parts_count integer, p_owner_participates boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_owner_share record;
  v_total_avail numeric(5,2);
  v_base_part numeric(5,2);
  v_owner_part numeric(5,2);
  v_invites_to_create int;
  v_i int;
  v_short_code varchar(6);
  v_exists boolean;
  v_created_codes jsonb := '[]'::jsonb;
  v_new_invite_id uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  if p_parts_count < 2 or p_parts_count > 10 then
    raise exception 'El número de partes debe estar comprendido entre 2 y 10';
  end if;

  select * into v_owner_share
  from public.ownership_shares
  where ticket_id = p_ticket_id and user_id = v_user_id and role = 'PROPIETARIO'
  for update;

  if not found then
    raise exception 'Solo el propietario puede gestionar el reparto del décimo';
  end if;

  if public.is_ticket_sharing_closed(p_ticket_id) then
    raise exception 'Este décimo ya se ha comprobado: ya no se puede compartir';
  end if;

  if exists (
    select 1 from public.ownership_shares
    where ticket_id = p_ticket_id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
  ) or exists (
    select 1 from public.pending_invites
    where ticket_id = p_ticket_id and status = 'PENDIENTE'
  ) then
    raise exception 'Este décimo ya está repartido. Para repartirlo de nuevo elimina antes todas sus participaciones';
  end if;

  v_total_avail := v_owner_share.percentage;

  if v_total_avail <= 0 then
    raise exception 'No hay porcentaje disponible para repartir';
  end if;

  -- v1.38.0: todas las partes iguales (truncado); el resto se lo queda el propietario
  v_base_part := trunc(v_total_avail / p_parts_count, 2);

  if p_owner_participates then
    v_invites_to_create := p_parts_count - 1;
  else
    v_invites_to_create := p_parts_count;
  end if;
  v_owner_part := v_total_avail - (v_base_part * v_invites_to_create);

  update public.ownership_shares
  set percentage = v_owner_part, updated_at = now()
  where id = v_owner_share.id;

  for v_i in 1..v_invites_to_create loop
    loop
      v_short_code := lpad(floor(random() * 900000 + 100000)::text, 6, '0');
      select exists (
        select 1 from public.pending_invites
        where short_code = v_short_code and status = 'PENDIENTE'
      ) into v_exists;
      exit when not v_exists;
    end loop;

    insert into public.pending_invites (
      ticket_id, created_by, label, percentage, short_code, status
    ) values (
      p_ticket_id, v_user_id, 'Parte ' || (v_i + (case when p_owner_participates then 1 else 0 end)),
      v_base_part, v_short_code, 'PENDIENTE'
    ) returning id into v_new_invite_id;

    v_created_codes := v_created_codes || jsonb_build_object(
      'invite_id', v_new_invite_id,
      'short_code', v_short_code,
      'percentage', v_base_part
    );
  end loop;

  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    p_ticket_id, v_user_id, 'REPARTO_IGUALITARIO', v_total_avail,
    jsonb_build_object(
      'parts_count', p_parts_count,
      'owner_participates', p_owner_participates,
      'owner_percentage', v_owner_part,
      'each_invite_percentage', v_base_part,
      'invites_created', v_invites_to_create
    )
  );

  return jsonb_build_object(
    'ticket_id', p_ticket_id,
    'total_split', v_total_avail,
    'owner_percentage', v_owner_part,
    'parts_count', p_parts_count,
    'invites', v_created_codes
  );
end;
$function$;

-- ---------------------------------------------------------------------------
-- 2. Eliminar una invitación: recuperar o repartir (reparto exacto)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_pending_invite(p_invite_id uuid, p_mode text default 'recuperar')
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_invite record;
  v_ticket record;
  v_mode text := lower(coalesce(p_mode, 'recuperar'));
  v_recipients int;
  v_each numeric(5,2) := 0;
  v_owner_extra numeric(5,2);
  v_share record;
  v_pct_text text;
  v_owner_pct numeric(5,2);
  v_others_count int;
  v_others_min numeric(5,2);
  v_others_max numeric(5,2);
  v_others_sum numeric(6,2);
  v_owner_in boolean;
  v_pool numeric(6,2);
  v_equal boolean := false;
  v_old_pct numeric(5,2);
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado: inicie sesión para realizar esta operación';
  end if;

  if v_mode not in ('recuperar', 'repartir') then
    raise exception 'Opción no válida: elige recuperar o repartir';
  end if;

  select pi.*, t.owner_id as ticket_owner_id into v_invite
  from public.pending_invites pi
  join public.tickets t on t.id = pi.ticket_id
  where pi.id = p_invite_id
    and (pi.created_by = v_user_id or t.owner_id = v_user_id)
    and pi.status = 'PENDIENTE'
  for update;

  if not found then
    raise exception 'Invitación pendiente no encontrada o no pertenece al usuario';
  end if;

  select * into v_ticket from public.tickets where id = v_invite.ticket_id;
  if v_ticket.status = 'LIQUIDADO' then
    raise exception 'No se pueden cancelar invitaciones de un décimo ya liquidado';
  end if;

  if v_mode = 'repartir' and public.is_ticket_sharing_closed(v_ticket.id) then
    raise exception 'Este décimo ya se ha comprobado: solo puedes recuperar la participación';
  end if;

  if v_mode = 'repartir' then
    -- Foto del reparto ANTES de cancelar (incluye la invitación que se elimina)
    select coalesce(percentage, 0) into v_owner_pct
    from public.ownership_shares
    where ticket_id = v_ticket.id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO'
    for update;

    select count(*), min(pct), max(pct), coalesce(sum(pct), 0)
    into v_others_count, v_others_min, v_others_max, v_others_sum
    from (
      select percentage as pct from public.ownership_shares
      where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
      union all
      select percentage from public.pending_invites
      where ticket_id = v_ticket.id and status = 'PENDIENTE'
    ) s;

    -- Reparto igualitario: todas las partes iguales y el propietario con su parte más unas
    -- centésimas de resto (participa) o solo el resto (no participa).
    if v_others_count > 0 and v_others_min = v_others_max then
      if abs(v_owner_pct - v_others_min) < 0.10 then
        v_equal := true; v_owner_in := true;
      elsif v_owner_pct < 0.10 then
        v_equal := true; v_owner_in := false;
      end if;
    end if;
  end if;

  update public.pending_invites
  set status = 'CANCELADA', updated_at = now()
  where id = v_invite.id;

  if v_mode = 'recuperar' then
    update public.ownership_shares
    set percentage = percentage + v_invite.percentage, updated_at = now()
    where ticket_id = v_invite.ticket_id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
  elsif v_equal then
    -- v1.38.0: recalcular el reparto completo para que todas las partes sigan iguales
    v_pool := v_owner_pct + v_others_sum;
    v_recipients := (v_others_count - 1) + (case when v_owner_in then 1 else 0 end);

    if v_recipients <= 0 or (v_others_count - 1) = 0 then
      -- No queda nadie más: todo vuelve al propietario
      update public.ownership_shares
      set percentage = v_pool, updated_at = now()
      where ticket_id = v_ticket.id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
      v_recipients := 1;
      v_each := v_pool;
    else
      v_each := trunc(v_pool / v_recipients, 2);

      for v_share in
        select id, user_id, percentage from public.ownership_shares
        where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
        for update
      loop
        v_old_pct := v_share.percentage;
        update public.ownership_shares set percentage = v_each, updated_at = now() where id = v_share.id;
        if v_each > v_old_pct then
          v_pct_text := regexp_replace(trim(to_char(v_each - v_old_pct, 'FM990.99')), '\.$', '');
          insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
          values (
            v_share.user_id, v_ticket.id, 'SHARE_INCREASED',
            'Tu participación ha aumentado',
            'El propietario del décimo ' || v_ticket.number || ' ha repartido una participación sin asignar: sumas un '
              || v_pct_text || '% y ahora tienes el '
              || regexp_replace(trim(to_char(v_each, 'FM990.99')), '\.$', '') || '%.',
            '/billete/' || v_ticket.id
          );
        end if;
      end loop;

      update public.pending_invites
      set percentage = v_each, updated_at = now()
      where ticket_id = v_ticket.id and status = 'PENDIENTE';

      update public.ownership_shares
      set percentage = v_pool - v_each * (v_others_count - 1), updated_at = now()
      where ticket_id = v_ticket.id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
    end if;
  else
    -- Reparto no igualitario: suma incremental (comportamiento anterior)
    select 1
      + (select count(*) from public.ownership_shares
         where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0)
      + (select count(*) from public.pending_invites
         where ticket_id = v_ticket.id and status = 'PENDIENTE')
    into v_recipients;

    v_each := trunc(v_invite.percentage / v_recipients, 2);
    v_owner_extra := v_invite.percentage - v_each * (v_recipients - 1);

    if v_each > 0 then
      v_pct_text := regexp_replace(trim(to_char(v_each, 'FM990.99')), '\.$', '');

      for v_share in
        update public.ownership_shares
        set percentage = percentage + v_each, updated_at = now()
        where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
        returning id, user_id, percentage
      loop
        insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
        values (
          v_share.user_id, v_ticket.id, 'SHARE_INCREASED',
          'Tu participación ha aumentado',
          'El propietario del décimo ' || v_ticket.number || ' ha repartido una participación sin asignar: sumas un '
            || v_pct_text || '% y ahora tienes el '
            || regexp_replace(trim(to_char(v_share.percentage, 'FM990.99')), '\.$', '') || '%.',
          '/billete/' || v_ticket.id
        );
      end loop;

      update public.pending_invites
      set percentage = percentage + v_each, updated_at = now()
      where ticket_id = v_ticket.id and status = 'PENDIENTE';
    end if;

    update public.ownership_shares
    set percentage = percentage + v_owner_extra, updated_at = now()
    where ticket_id = v_ticket.id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
  end if;

  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    v_invite.ticket_id, v_user_id, 'PARTICIPACION_CANCELADA', v_invite.percentage,
    jsonb_build_object('invite_id', p_invite_id, 'short_code', v_invite.short_code, 'mode', v_mode,
                       'each_percentage', case when v_mode = 'repartir' then v_each else null end,
                       'recipients', case when v_mode = 'repartir' then v_recipients else null end,
                       'exact_resplit', case when v_mode = 'repartir' then v_equal else null end)
  );

  return true;
end;
$function$;

revoke execute on function public.cancel_pending_invite(uuid, text) from public, anon;
grant execute on function public.cancel_pending_invite(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Editar los datos de un décimo (solo propietario, sin participaciones aceptadas ni firmas)
-- ---------------------------------------------------------------------------
create or replace function public.can_edit_ticket_details(p_ticket_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  select exists (
    select 1 from public.tickets t
    where t.id = p_ticket_id
      and t.owner_id = auth.uid()
      and t.status = 'PENDIENTE'
      and not public.is_ticket_sharing_closed(t.id)
      and not exists (
        select 1 from public.ownership_shares s
        where s.ticket_id = t.id and s.role = 'PARTICIPANTE' and s.status = 'ACEPTADA' and s.percentage > 0
      )
      and not exists (select 1 from public.ticket_certifications c where c.ticket_id = t.id)
      and not exists (select 1 from public.ticket_handwritten_signatures h where h.ticket_id = t.id)
      and not exists (select 1 from public.ticket_legal_events e where e.ticket_id = t.id)
  );
$function$;

revoke execute on function public.can_edit_ticket_details(uuid) from public, anon;
grant execute on function public.can_edit_ticket_details(uuid) to authenticated;

create or replace function public.update_ticket_details(
  p_ticket_id uuid,
  p_number character varying,
  p_serie character varying,
  p_fraccion character varying,
  p_draw_type text,
  p_draw_name text,
  p_draw_date date,
  p_decimo_count integer
)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid := auth.uid();
  v_ticket record;
  v_count integer := coalesce(p_decimo_count, 1);
  v_unit_price numeric;
  v_changes jsonb := '{}'::jsonb;
begin
  if v_user_id is null then
    raise exception 'No autenticado: inicia sesión para editar el décimo';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id for update;
  if not found or v_ticket.owner_id <> v_user_id then
    raise exception 'Solo el propietario puede editar este décimo' using errcode = '42501';
  end if;

  if not public.can_edit_ticket_details(p_ticket_id) then
    raise exception 'Este décimo ya no se puede editar: tiene participaciones aceptadas, está firmado o ya se ha comprobado'
      using errcode = '42501';
  end if;

  if p_number is null or p_number !~ '^[0-9]{5}$' then
    raise exception 'El número del décimo debe tener 5 cifras (00000 a 99999)' using errcode = '22023';
  end if;
  if p_serie is not null and p_serie !~ '^[0-9]{1,3}$' then
    raise exception 'La serie debe tener entre 1 y 3 cifras' using errcode = '22023';
  end if;
  if p_fraccion is not null and p_fraccion !~ '^[0-9]{1,2}$' then
    raise exception 'La fracción debe tener 1 o 2 cifras' using errcode = '22023';
  end if;
  if p_draw_type not in ('NAVIDAD', 'EL_NINO') then
    raise exception 'Sorteo no válido' using errcode = '22023';
  end if;
  if p_draw_name is null or length(trim(p_draw_name)) = 0 or length(p_draw_name) > 120 then
    raise exception 'Nombre del sorteo no válido' using errcode = '22023';
  end if;
  if p_draw_date is null then
    raise exception 'Fecha del sorteo no válida' using errcode = '22023';
  end if;
  if v_count < 1 or v_count > 10 then
    raise exception 'La cantidad de décimos debe estar entre 1 y 10' using errcode = '22023';
  end if;

  -- Precio por décimo conservado; el total se recalcula con la nueva cantidad
  v_unit_price := round(v_ticket.ticket_price / greatest(v_ticket.decimo_count, 1), 2);

  if v_ticket.number is distinct from p_number then
    v_changes := v_changes || jsonb_build_object('number', jsonb_build_array(v_ticket.number, p_number));
  end if;
  if v_ticket.serie is distinct from p_serie then
    v_changes := v_changes || jsonb_build_object('serie', jsonb_build_array(v_ticket.serie, p_serie));
  end if;
  if v_ticket.fraccion is distinct from p_fraccion then
    v_changes := v_changes || jsonb_build_object('fraccion', jsonb_build_array(v_ticket.fraccion, p_fraccion));
  end if;
  if v_ticket.draw_type is distinct from p_draw_type or v_ticket.draw_name is distinct from p_draw_name
     or v_ticket.draw_date is distinct from p_draw_date then
    v_changes := v_changes || jsonb_build_object('draw', jsonb_build_array(
      v_ticket.draw_name || ' ' || v_ticket.draw_date, p_draw_name || ' ' || p_draw_date));
  end if;
  if v_ticket.decimo_count is distinct from v_count then
    v_changes := v_changes || jsonb_build_object('decimo_count', jsonb_build_array(v_ticket.decimo_count, v_count));
  end if;

  if v_changes = '{}'::jsonb then
    return false;
  end if;

  update public.tickets
  set number = p_number,
      serie = p_serie,
      fraccion = p_fraccion,
      draw_type = p_draw_type,
      draw_name = p_draw_name,
      draw_date = p_draw_date,
      decimo_count = v_count,
      ticket_price = round(v_unit_price * v_count, 2),
      -- Si cambia el número ya no vale el código de barras escaneado
      barcode_raw = case when v_ticket.number is distinct from p_number then null else barcode_raw end,
      updated_at = now()
  where id = p_ticket_id;

  insert into public.audit_events (ticket_id, actor_id, action, metadata)
  values (p_ticket_id, v_user_id, 'DECIMO_EDITADO', jsonb_build_object('changes', v_changes));

  return true;
end;
$function$;

revoke execute on function public.update_ticket_details(uuid, character varying, character varying, character varying, text, text, date, integer) from public, anon;
grant execute on function public.update_ticket_details(uuid, character varying, character varying, character varying, text, text, date, integer) to authenticated;

-- ROLLBACK:
-- (No borra datos: las participaciones e invitaciones conservan sus porcentajes y los eventos
--  DECIMO_EDITADO quedan en la auditoría.)
-- drop function if exists public.update_ticket_details(uuid, character varying, character varying, character varying, text, text, date, integer);
-- drop function if exists public.can_edit_ticket_details(uuid);
-- Definiciones anteriores (v1.35.0):
-- CREATE OR REPLACE FUNCTION public.create_equal_split_participations(p_ticket_id uuid, p_parts_count integer, p_owner_participates boolean DEFAULT true)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_owner_share record;
--   v_total_avail numeric(5,2);
--   v_base_part numeric(5,2);
--   v_owner_part numeric(5,2);
--   v_invites_to_create int;
--   v_i int;
--   v_short_code varchar(6);
--   v_exists boolean;
--   v_created_codes jsonb := '[]'::jsonb;
--   v_new_invite_id uuid;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
-- 
--   if p_parts_count < 2 or p_parts_count > 10 then
--     raise exception 'El número de partes debe estar comprendido entre 2 y 10';
--   end if;
-- 
--   select * into v_owner_share
--   from public.ownership_shares
--   where ticket_id = p_ticket_id and user_id = v_user_id and role = 'PROPIETARIO'
--   for update;
-- 
--   if not found then
--     raise exception 'Solo el propietario puede gestionar el reparto del décimo';
--   end if;
-- 
--   -- v1.35.0: no se comparte un décimo ya comprobado (premiado o no)
--   if public.is_ticket_sharing_closed(p_ticket_id) then
--     raise exception 'Este décimo ya se ha comprobado: ya no se puede compartir';
--   end if;
-- 
--   -- v1.35.0: solo se reparte una vez; para volver a repartir hay que eliminar todas las participaciones
--   if exists (
--     select 1 from public.ownership_shares
--     where ticket_id = p_ticket_id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
--   ) or exists (
--     select 1 from public.pending_invites
--     where ticket_id = p_ticket_id and status = 'PENDIENTE'
--   ) then
--     raise exception 'Este décimo ya está repartido. Para repartirlo de nuevo elimina antes todas sus participaciones';
--   end if;
-- 
--   v_total_avail := v_owner_share.percentage;
-- 
--   if v_total_avail <= 0 then
--     raise exception 'No hay porcentaje disponible para repartir';
--   end if;
-- 
--   v_base_part := round(v_total_avail / p_parts_count, 2);
-- 
--   if p_owner_participates then
--     v_owner_part := v_total_avail - (v_base_part * (p_parts_count - 1));
--     v_invites_to_create := p_parts_count - 1;
--   else
--     v_owner_part := 0.00;
--     v_invites_to_create := p_parts_count;
--   end if;
-- 
--   update public.ownership_shares
--   set percentage = v_owner_part, updated_at = now()
--   where id = v_owner_share.id;
-- 
--   -- Crear las invitaciones pendientes
--   for v_i in 1..v_invites_to_create loop
--     loop
--       v_short_code := lpad(floor(random() * 900000 + 100000)::text, 6, '0');
--       select exists (
--         select 1 from public.pending_invites
--         where short_code = v_short_code and status = 'PENDIENTE'
--       ) into v_exists;
--       exit when not v_exists;
--     end loop;
-- 
--     insert into public.pending_invites (
--       ticket_id, created_by, label, percentage, short_code, status
--     ) values (
--       p_ticket_id, v_user_id, 'Parte ' || (v_i + (case when p_owner_participates then 1 else 0 end)),
--       v_base_part, v_short_code, 'PENDIENTE'
--     ) returning id into v_new_invite_id;
-- 
--     v_created_codes := v_created_codes || jsonb_build_object(
--       'invite_id', v_new_invite_id,
--       'short_code', v_short_code,
--       'percentage', v_base_part
--     );
--   end loop;
-- 
--   -- Auditoría
--   insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
--   values (
--     p_ticket_id, v_user_id, 'REPARTO_IGUALITARIO', v_total_avail,
--     jsonb_build_object(
--       'parts_count', p_parts_count,
--       'owner_participates', p_owner_participates,
--       'owner_percentage', v_owner_part,
--       'each_invite_percentage', v_base_part,
--       'invites_created', v_invites_to_create
--     )
--   );
-- 
--   return jsonb_build_object(
--     'ticket_id', p_ticket_id,
--     'total_split', v_total_avail,
--     'owner_percentage', v_owner_part,
--     'parts_count', p_parts_count,
--     'invites', v_created_codes
--   );
-- end;
-- $function$;
--
-- create or replace function public.cancel_pending_invite(p_invite_id uuid, p_mode text default 'recuperar')
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_invite record;
--   v_ticket record;
--   v_mode text := lower(coalesce(p_mode, 'recuperar'));
--   v_recipients int;
--   v_each numeric(5,2) := 0;
--   v_owner_extra numeric(5,2);
--   v_share record;
--   v_pct_text text;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado: inicie sesión para realizar esta operación';
--   end if;
-- 
--   if v_mode not in ('recuperar', 'repartir') then
--     raise exception 'Opción no válida: elige recuperar o repartir';
--   end if;
-- 
--   select pi.*, t.owner_id as ticket_owner_id into v_invite
--   from public.pending_invites pi
--   join public.tickets t on t.id = pi.ticket_id
--   where pi.id = p_invite_id
--     and (pi.created_by = v_user_id or t.owner_id = v_user_id)
--     and pi.status = 'PENDIENTE'
--   for update;
-- 
--   if not found then
--     raise exception 'Invitación pendiente no encontrada o no pertenece al usuario';
--   end if;
-- 
--   -- Comprobar estado del décimo
--   select * into v_ticket from public.tickets where id = v_invite.ticket_id;
--   if v_ticket.status = 'LIQUIDADO' then
--     raise exception 'No se pueden cancelar invitaciones de un décimo ya liquidado';
--   end if;
-- 
--   if v_mode = 'repartir' and public.is_ticket_sharing_closed(v_ticket.id) then
--     raise exception 'Este décimo ya se ha comprobado: solo puedes recuperar la participación';
--   end if;
-- 
--   -- Marcar invitación como cancelada
--   update public.pending_invites
--   set status = 'CANCELADA', updated_at = now()
--   where id = v_invite.id;
-- 
--   if v_mode = 'recuperar' then
--     -- Reintegrar porcentaje al propietario del décimo
--     update public.ownership_shares
--     set percentage = percentage + v_invite.percentage, updated_at = now()
--     where ticket_id = v_invite.ticket_id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
--   else
--     -- Repartir a partes iguales: propietario + participaciones aceptadas + invitaciones pendientes.
--     -- Se redondea a la baja y el resto (céntimos de porcentaje) se queda el propietario.
--     select 1
--       + (select count(*) from public.ownership_shares
--          where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0)
--       + (select count(*) from public.pending_invites
--          where ticket_id = v_ticket.id and status = 'PENDIENTE')
--     into v_recipients;
-- 
--     v_each := trunc(v_invite.percentage / v_recipients, 2);
--     v_owner_extra := v_invite.percentage - v_each * (v_recipients - 1);
-- 
--     if v_each > 0 then
--       v_pct_text := regexp_replace(trim(to_char(v_each, 'FM990.99')), '\.$', '');
-- 
--       for v_share in
--         update public.ownership_shares
--         set percentage = percentage + v_each, updated_at = now()
--         where ticket_id = v_ticket.id and role = 'PARTICIPANTE' and status = 'ACEPTADA' and percentage > 0
--         returning id, user_id, percentage
--       loop
--         insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--         values (
--           v_share.user_id, v_ticket.id, 'SHARE_INCREASED',
--           'Tu participación ha aumentado',
--           'El propietario del décimo ' || v_ticket.number || ' ha repartido una participación sin asignar: sumas un '
--             || v_pct_text || '% y ahora tienes el '
--             || regexp_replace(trim(to_char(v_share.percentage, 'FM990.99')), '\.$', '') || '%.',
--           '/billete/' || v_ticket.id
--         );
--       end loop;
-- 
--       update public.pending_invites
--       set percentage = percentage + v_each, updated_at = now()
--       where ticket_id = v_ticket.id and status = 'PENDIENTE';
--     end if;
-- 
--     update public.ownership_shares
--     set percentage = percentage + v_owner_extra, updated_at = now()
--     where ticket_id = v_ticket.id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
--   end if;
-- 
--   -- Auditoría inmutable
--   insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
--   values (
--     v_invite.ticket_id, v_user_id, 'PARTICIPACION_CANCELADA', v_invite.percentage,
--     jsonb_build_object('invite_id', p_invite_id, 'short_code', v_invite.short_code, 'mode', v_mode,
--                        'each_percentage', case when v_mode = 'repartir' then v_each else null end,
--                        'recipients', case when v_mode = 'repartir' then v_recipients else null end)
--   );
-- 
--   return true;
-- end;
-- $function$;
-- revoke execute on function public.cancel_pending_invite(uuid, text) from public, anon;
-- grant execute on function public.cancel_pending_invite(uuid, text) to authenticated;
