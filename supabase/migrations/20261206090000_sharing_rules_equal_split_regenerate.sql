-- v1.35.0 · Reglas de reparto
-- 1. Solo reparto a partes iguales: se retira a la app el permiso de crear participaciones con porcentaje manual.
-- 2. Compartir se bloquea cuando el décimo ya se ha comprobado (premiado o no) o está liquidado.
--    Las invitaciones pendientes en ese momento se pueden seguir aceptando o rechazando.
-- 3. Un décimo con participaciones (aceptadas o pendientes) no se puede volver a repartir
--    hasta que se eliminen todas.
-- 4. Si alguien rechaza una invitación o renuncia a su participación, se crea otra invitación
--    del mismo porcentaje (marcada en pending_invites.regenerated_from).
-- 5. Al eliminar una invitación, el propietario elige: 'recuperar' (vuelve a su parte) o
--    'repartir' (a partes iguales entre el propietario, las participaciones aceptadas y las
--    invitaciones pendientes).

-- ---------------------------------------------------------------------------
-- Columna nueva: origen de la invitación regenerada (NULL en las invitaciones normales).
-- No está en la lista blanca de guard_client_invite_update: la app no puede cambiarla.
-- ---------------------------------------------------------------------------
alter table public.pending_invites
  add column if not exists regenerated_from text
  constraint pending_invites_regenerated_from_check
  check (regenerated_from is null or regenerated_from in ('RECHAZADA', 'RENUNCIADA'));

comment on column public.pending_invites.regenerated_from is
  'v1.35.0: si no es NULL, invitación creada automáticamente al rechazar (RECHAZADA) o renunciar (RENUNCIADA) a otra del mismo porcentaje.';

-- ---------------------------------------------------------------------------
-- Ayudante: ¿el décimo ya se ha comprobado (o está liquidado)?
-- ---------------------------------------------------------------------------
create or replace function public.is_ticket_sharing_closed(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce((
    select t.last_checked_at is not null
        or t.status in ('VALIDADO', 'LIQUIDADO')
        or coalesce(t.prize_amount_cents, 0) > 0
    from public.tickets t
    where t.id = p_ticket_id
  ), true);
$$;

revoke execute on function public.is_ticket_sharing_closed(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ayudante interno: crea la invitación regenerada (no lo puede llamar la app).
-- ---------------------------------------------------------------------------
create or replace function public.create_regenerated_invite(
  p_ticket_id uuid,
  p_owner_id uuid,
  p_percentage numeric,
  p_label text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_short_code varchar(6);
  v_exists boolean;
  v_invite_id uuid;
begin
  loop
    v_short_code := lpad(floor(random() * 900000 + 100000)::text, 6, '0');
    select exists (
      select 1 from public.pending_invites
      where short_code = v_short_code and status = 'PENDIENTE'
    ) into v_exists;
    exit when not v_exists;
  end loop;

  insert into public.pending_invites (
    ticket_id, created_by, label, percentage, short_code, status, regenerated_from
  ) values (
    p_ticket_id, p_owner_id, p_label, p_percentage, v_short_code, 'PENDIENTE', p_reason
  ) returning id into v_invite_id;

  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    p_ticket_id, p_owner_id, 'PARTICIPACION_CREADA', p_percentage,
    jsonb_build_object('invite_id', v_invite_id, 'short_code', v_short_code, 'label', p_label,
                       'regenerated_from', p_reason, 'automatic', true)
  );

  return v_invite_id;
end;
$$;

revoke execute on function public.create_regenerated_invite(uuid, uuid, numeric, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Solo partes iguales
-- ---------------------------------------------------------------------------
revoke execute on function public.create_manual_participation(uuid, numeric, text) from authenticated;

-- ---------------------------------------------------------------------------
-- 2 y 3. Reparto a partes iguales: bloqueado si ya se comprobó o si ya hay participaciones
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

  -- v1.35.0: no se comparte un décimo ya comprobado (premiado o no)
  if public.is_ticket_sharing_closed(p_ticket_id) then
    raise exception 'Este décimo ya se ha comprobado: ya no se puede compartir';
  end if;

  -- v1.35.0: solo se reparte una vez; para volver a repartir hay que eliminar todas las participaciones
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

  v_base_part := round(v_total_avail / p_parts_count, 2);

  if p_owner_participates then
    v_owner_part := v_total_avail - (v_base_part * (p_parts_count - 1));
    v_invites_to_create := p_parts_count - 1;
  else
    v_owner_part := 0.00;
    v_invites_to_create := p_parts_count;
  end if;

  update public.ownership_shares
  set percentage = v_owner_part, updated_at = now()
  where id = v_owner_share.id;

  -- Crear las invitaciones pendientes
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

  -- Auditoría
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
-- 4a. Rechazar invitación: se regenera otra del mismo porcentaje
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_pending_invite(p_code_or_token text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_invite record;
  v_ticket record;
  v_new_invite_id uuid;
  v_pct_text text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_invite
  from public.pending_invites
  where (invite_token::text = p_code_or_token or short_code = p_code_or_token)
    and status = 'PENDIENTE'
  for update;

  if not found then
    raise exception 'Invitación no encontrada o ya procesada';
  end if;

  select * into v_ticket from public.tickets where id = v_invite.ticket_id;
  v_pct_text := trim(to_char(v_invite.percentage, 'FM990.99'));
  v_pct_text := regexp_replace(v_pct_text, '\.$', '');

  -- Marcar invitación como rechazada
  update public.pending_invites
  set status = 'RECHAZADA', updated_at = now()
  where id = v_invite.id;

  if not public.is_ticket_sharing_closed(v_ticket.id) then
    -- v1.35.0: se crea otra invitación del mismo porcentaje para compartirla con otra persona
    v_new_invite_id := public.create_regenerated_invite(
      v_ticket.id, v_ticket.owner_id, v_invite.percentage, v_invite.label, 'RECHAZADA'
    );
  else
    -- Décimo ya comprobado: no se puede volver a compartir, el porcentaje vuelve al propietario
    update public.ownership_shares
    set percentage = percentage + v_invite.percentage, updated_at = now()
    where ticket_id = v_invite.ticket_id and user_id = v_ticket.owner_id and role = 'PROPIETARIO';
  end if;

  -- Auditoría
  insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
  values (
    v_ticket.id, v_user_id, v_ticket.owner_id, 'PARTICIPACION_RECHAZADA', v_invite.percentage,
    jsonb_build_object('invite_id', v_invite.id, 'short_code', v_invite.short_code,
                       'regenerated_invite_id', v_new_invite_id)
  );

  -- Notificar al propietario
  insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
  values (
    v_ticket.owner_id, v_ticket.id, 'INVITE_REJECTED',
    'Invitación rechazada',
    case when v_new_invite_id is not null then
      'Han rechazado una invitación del ' || v_pct_text || '% del décimo ' || v_ticket.number
        || '. Tienes otra del mismo porcentaje lista para compartir con otra persona.'
    else
      'Una invitación del ' || v_pct_text || '% para el décimo ' || v_ticket.number || ' fue rechazada. El porcentaje ha regresado a tu saldo.'
    end,
    '/billete/' || v_ticket.id
  );

  return true;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4b. Renuncia voluntaria: se regenera una invitación del mismo porcentaje
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.renounce_own_participation(p_share_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_share record;
  v_ticket record;
  v_restored_percentage numeric(5,2);
  v_participant_name text;
  v_new_invite_id uuid;
  v_pct_text text;
begin
  -- 1. Verificar autenticación
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  -- 2. Bloquear y verificar la cuota del participante
  select * into v_share
  from public.ownership_shares
  where id = p_share_id
  for update;

  if not found then
    raise exception 'Participación no encontrada';
  end if;

  if v_share.user_id <> v_user_id then
    raise exception 'No tienes permisos para renunciar a esta participación';
  end if;

  if v_share.role <> 'PARTICIPANTE' then
    raise exception 'Solo un participante puede renunciar voluntariamente a su cuota';
  end if;

  if v_share.status <> 'ACEPTADA' or coalesce(v_share.percentage, 0) <= 0 then
    raise exception 'La participación no se encuentra en estado activa o no tiene porcentaje';
  end if;

  -- 3. Bloquear y verificar el décimo asociado
  select * into v_ticket
  from public.tickets
  where id = v_share.ticket_id
  for update;

  if not found then
    raise exception 'Décimo asociado no encontrado';
  end if;

  if v_ticket.status = 'LIQUIDADO' then
    raise exception 'No se puede renunciar a una participación de un décimo ya liquidado';
  end if;

  if v_ticket.status = 'VALIDADO' and coalesce(v_ticket.prize_amount_cents, 0) > 0 then
    raise exception 'No se puede renunciar a una participación de un décimo premiado pendiente de cobro';
  end if;

  v_restored_percentage := v_share.percentage;
  v_pct_text := regexp_replace(trim(to_char(v_restored_percentage, 'FM990.99')), '\.$', '');

  -- Obtener nombre del participante para la notificación y auditoría
  select coalesce(display_name, email, 'Un participante') into v_participant_name
  from public.profiles
  where id = v_user_id;

  -- 4. Marcar la cuota del participante como RENUNCIADA con 0.00%
  update public.ownership_shares
  set status = 'RENUNCIADA',
      percentage = 0.00,
      waiver_requested = false,
      updated_at = now()
  where id = v_share.id;

  -- 5. v1.35.0: si el décimo aún se puede compartir, se crea otra invitación del mismo porcentaje;
  --    si ya se comprobó, el porcentaje vuelve al propietario como antes.
  if not public.is_ticket_sharing_closed(v_ticket.id) then
    v_new_invite_id := public.create_regenerated_invite(
      v_ticket.id, v_ticket.owner_id, v_restored_percentage, null, 'RENUNCIADA'
    );
  else
    update public.ownership_shares
    set percentage = percentage + v_restored_percentage,
        updated_at = now()
    where ticket_id = v_ticket.id
      and user_id = v_ticket.owner_id
      and role = 'PROPIETARIO';
  end if;

  -- 6. Insertar registro inmutable en auditoría
  insert into public.audit_events (
    ticket_id,
    actor_id,
    target_user_id,
    action,
    percentage,
    metadata
  )
  values (
    v_ticket.id,
    v_user_id,
    v_ticket.owner_id,
    'RENUNCIA_VOLUNTARIA_PARTICIPANTE',
    v_restored_percentage,
    jsonb_build_object(
      'share_id', p_share_id,
      'restored_percentage', v_restored_percentage,
      'ticket_number', v_ticket.number,
      'participant_name', v_participant_name,
      'regenerated_invite_id', v_new_invite_id
    )
  );

  -- 7. Notificar al propietario y activar Web Push
  insert into public.notifications (
    user_id,
    ticket_id,
    type,
    title,
    body,
    action_url
  )
  values (
    v_ticket.owner_id,
    v_ticket.id,
    'PARTICIPANT_WAIVED',
    'Renuncia voluntaria de cuota',
    case when v_new_invite_id is not null then
      v_participant_name || ' ha renunciado a su participación del ' || v_pct_text || '% en el décimo '
        || v_ticket.number || '. Tienes otra del mismo porcentaje lista para compartir con otra persona.'
    else
      v_participant_name || ' ha renunciado a su participación del ' || v_pct_text || '% en el décimo '
        || v_ticket.number || '. El porcentaje ha vuelto a tu custodia.'
    end,
    '/billetes/' || v_ticket.id
  );

  return true;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Eliminar una invitación: recuperar o repartir a partes iguales
-- ---------------------------------------------------------------------------
drop function if exists public.cancel_pending_invite(uuid);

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

  -- Comprobar estado del décimo
  select * into v_ticket from public.tickets where id = v_invite.ticket_id;
  if v_ticket.status = 'LIQUIDADO' then
    raise exception 'No se pueden cancelar invitaciones de un décimo ya liquidado';
  end if;

  if v_mode = 'repartir' and public.is_ticket_sharing_closed(v_ticket.id) then
    raise exception 'Este décimo ya se ha comprobado: solo puedes recuperar la participación';
  end if;

  -- Marcar invitación como cancelada
  update public.pending_invites
  set status = 'CANCELADA', updated_at = now()
  where id = v_invite.id;

  if v_mode = 'recuperar' then
    -- Reintegrar porcentaje al propietario del décimo
    update public.ownership_shares
    set percentage = percentage + v_invite.percentage, updated_at = now()
    where ticket_id = v_invite.ticket_id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
  else
    -- Repartir a partes iguales: propietario + participaciones aceptadas + invitaciones pendientes.
    -- Se redondea a la baja y el resto (céntimos de porcentaje) se queda el propietario.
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

  -- Auditoría inmutable
  insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
  values (
    v_invite.ticket_id, v_user_id, 'PARTICIPACION_CANCELADA', v_invite.percentage,
    jsonb_build_object('invite_id', p_invite_id, 'short_code', v_invite.short_code, 'mode', v_mode,
                       'each_percentage', case when v_mode = 'repartir' then v_each else null end,
                       'recipients', case when v_mode = 'repartir' then v_recipients else null end)
  );

  return true;
end;
$function$;

revoke execute on function public.cancel_pending_invite(uuid, text) from public, anon;
grant execute on function public.cancel_pending_invite(uuid, text) to authenticated;

-- ROLLBACK:
-- (La reversión no borra invitaciones ni participaciones; solo elimina la marca regenerated_from.)
-- drop function if exists public.cancel_pending_invite(uuid, text);
-- CREATE OR REPLACE FUNCTION public.cancel_pending_invite(p_invite_id uuid)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_invite record;
--   v_ticket record;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado: inicie sesión para realizar esta operación';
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
--   -- Marcar invitación como cancelada
--   update public.pending_invites
--   set status = 'CANCELADA', updated_at = now()
--   where id = v_invite.id;
--
--   -- Reintegrar porcentaje al propietario del décimo
--   update public.ownership_shares
--   set percentage = percentage + v_invite.percentage, updated_at = now()
--   where ticket_id = v_invite.ticket_id and user_id = v_invite.ticket_owner_id and role = 'PROPIETARIO';
--
--   -- Auditoría inmutable
--   insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
--   values (
--     v_invite.ticket_id, v_user_id, 'PARTICIPACION_CANCELADA', v_invite.percentage,
--     jsonb_build_object('invite_id', p_invite_id, 'short_code', v_invite.short_code)
--   );
--
--   return true;
-- end;
-- $function$;
-- revoke execute on function public.cancel_pending_invite(uuid) from public, anon;
-- grant execute on function public.cancel_pending_invite(uuid) to authenticated;
--
-- CREATE OR REPLACE FUNCTION public.renounce_own_participation(p_share_id uuid)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_share record;
--   v_ticket record;
--   v_restored_percentage numeric(5,2);
--   v_participant_name text;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--   select * into v_share from public.ownership_shares where id = p_share_id for update;
--   if not found then
--     raise exception 'Participación no encontrada';
--   end if;
--   if v_share.user_id <> v_user_id then
--     raise exception 'No tienes permisos para renunciar a esta participación';
--   end if;
--   if v_share.role <> 'PARTICIPANTE' then
--     raise exception 'Solo un participante puede renunciar voluntariamente a su cuota';
--   end if;
--   if v_share.status <> 'ACEPTADA' or coalesce(v_share.percentage, 0) <= 0 then
--     raise exception 'La participación no se encuentra en estado activa o no tiene porcentaje';
--   end if;
--   select * into v_ticket from public.tickets where id = v_share.ticket_id for update;
--   if not found then
--     raise exception 'Décimo asociado no encontrado';
--   end if;
--   if v_ticket.status = 'LIQUIDADO' then
--     raise exception 'No se puede renunciar a una participación de un décimo ya liquidado';
--   end if;
--   if v_ticket.status = 'VALIDADO' and coalesce(v_ticket.prize_amount_cents, 0) > 0 then
--     raise exception 'No se puede renunciar a una participación de un décimo premiado pendiente de cobro';
--   end if;
--   v_restored_percentage := v_share.percentage;
--   select coalesce(display_name, email, 'Un participante') into v_participant_name
--   from public.profiles where id = v_user_id;
--   update public.ownership_shares
--   set percentage = percentage + v_restored_percentage, updated_at = now()
--   where ticket_id = v_ticket.id and user_id = v_ticket.owner_id and role = 'PROPIETARIO';
--   update public.ownership_shares
--   set status = 'RENUNCIADA', percentage = 0.00, waiver_requested = false, updated_at = now()
--   where id = v_share.id;
--   insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
--   values (
--     v_ticket.id, v_user_id, v_ticket.owner_id, 'RENUNCIA_VOLUNTARIA_PARTICIPANTE', v_restored_percentage,
--     jsonb_build_object('share_id', p_share_id, 'restored_percentage', v_restored_percentage,
--                        'ticket_number', v_ticket.number, 'participant_name', v_participant_name)
--   );
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--   values (
--     v_ticket.owner_id, v_ticket.id, 'PARTICIPANT_WAIVED', 'Renuncia voluntaria de cuota',
--     v_participant_name || ' ha renunciado a su participación del ' || trim(to_char(v_restored_percentage, '990.99')) || '% en el décimo ' || v_ticket.number || '. El porcentaje ha vuelto a tu custodia.',
--     '/billetes/' || v_ticket.id
--   );
--   return true;
-- end;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.reject_pending_invite(p_code_or_token text)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_invite record;
--   v_ticket record;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--   select * into v_invite from public.pending_invites
--   where (invite_token::text = p_code_or_token or short_code = p_code_or_token) and status = 'PENDIENTE'
--   for update;
--   if not found then
--     raise exception 'Invitación no encontrada o ya procesada';
--   end if;
--   select * into v_ticket from public.tickets where id = v_invite.ticket_id;
--   update public.pending_invites set status = 'RECHAZADA', updated_at = now() where id = v_invite.id;
--   update public.ownership_shares
--   set percentage = percentage + v_invite.percentage, updated_at = now()
--   where ticket_id = v_invite.ticket_id and user_id = v_ticket.owner_id and role = 'PROPIETARIO';
--   insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
--   values (
--     v_ticket.id, v_user_id, v_ticket.owner_id, 'PARTICIPACION_RECHAZADA', v_invite.percentage,
--     jsonb_build_object('invite_id', v_invite.id, 'short_code', v_invite.short_code)
--   );
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--   values (
--     v_ticket.owner_id, v_ticket.id, 'INVITE_REJECTED', 'Invitación rechazada',
--     'Una invitación del ' || v_invite.percentage || '% para el décimo ' || v_ticket.number || ' fue rechazada. El porcentaje ha regresado a tu saldo.',
--     '/billete/' || v_ticket.id
--   );
--   return true;
-- end;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.create_equal_split_participations(p_ticket_id uuid, p_parts_count integer, p_owner_participates boolean DEFAULT true)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_owner_share record;
--   v_cancelled_sum numeric(5,2) := 0;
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
--   if p_parts_count < 2 or p_parts_count > 10 then
--     raise exception 'El número de partes debe estar comprendido entre 2 y 10';
--   end if;
--   select * into v_owner_share from public.ownership_shares
--   where ticket_id = p_ticket_id and user_id = v_user_id and role = 'PROPIETARIO' for update;
--   if not found then
--     raise exception 'Solo el propietario puede gestionar el reparto del décimo';
--   end if;
--   select coalesce(sum(percentage), 0) into v_cancelled_sum
--   from public.pending_invites where ticket_id = p_ticket_id and status = 'PENDIENTE';
--   if v_cancelled_sum > 0 then
--     update public.pending_invites set status = 'CANCELADA', updated_at = now()
--     where ticket_id = p_ticket_id and status = 'PENDIENTE';
--   end if;
--   v_total_avail := v_owner_share.percentage + v_cancelled_sum;
--   if v_total_avail <= 0 then
--     raise exception 'No hay porcentaje disponible para repartir';
--   end if;
--   if p_owner_participates then
--     v_base_part := round(v_total_avail / p_parts_count, 2);
--     v_owner_part := v_total_avail - (v_base_part * (p_parts_count - 1));
--     v_invites_to_create := p_parts_count - 1;
--     update public.ownership_shares set percentage = v_owner_part, updated_at = now() where id = v_owner_share.id;
--   else
--     v_base_part := round(v_total_avail / p_parts_count, 2);
--     v_owner_part := 0.00;
--     v_invites_to_create := p_parts_count;
--     update public.ownership_shares set percentage = 0.00, updated_at = now() where id = v_owner_share.id;
--   end if;
--   for v_i in 1..v_invites_to_create loop
--     loop
--       v_short_code := lpad(floor(random() * 900000 + 100000)::text, 6, '0');
--       select exists (select 1 from public.pending_invites where short_code = v_short_code and status = 'PENDIENTE') into v_exists;
--       exit when not v_exists;
--     end loop;
--     insert into public.pending_invites (ticket_id, created_by, label, percentage, short_code, status)
--     values (p_ticket_id, v_user_id, 'Parte ' || (v_i + (case when p_owner_participates then 1 else 0 end)), v_base_part, v_short_code, 'PENDIENTE')
--     returning id into v_new_invite_id;
--     v_created_codes := v_created_codes || jsonb_build_object('invite_id', v_new_invite_id, 'short_code', v_short_code, 'percentage', v_base_part);
--   end loop;
--   insert into public.audit_events (ticket_id, actor_id, action, percentage, metadata)
--   values (p_ticket_id, v_user_id, 'REPARTO_IGUALITARIO', v_total_avail,
--     jsonb_build_object('parts_count', p_parts_count, 'owner_participates', p_owner_participates,
--       'owner_percentage', v_owner_part, 'each_invite_percentage', v_base_part, 'invites_created', v_invites_to_create));
--   return jsonb_build_object('ticket_id', p_ticket_id, 'total_split', v_total_avail, 'owner_percentage', v_owner_part,
--     'parts_count', p_parts_count, 'invites', v_created_codes);
-- end;
-- $function$;
--
-- grant execute on function public.create_manual_participation(uuid, numeric, text) to authenticated;
-- drop function if exists public.create_regenerated_invite(uuid, uuid, numeric, text, text);
-- drop function if exists public.is_ticket_sharing_closed(uuid);
-- alter table public.pending_invites drop column if exists regenerated_from;
