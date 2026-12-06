-- v1.35.0 · Reglas de reparto (2/2)
-- 1. Al aceptar una renuncia solicitada por el propietario también se crea otra invitación del mismo
--    porcentaje (como en la renuncia voluntaria), salvo que el décimo ya se haya comprobado.
-- 2. Reparto a partes iguales sin el propietario: la diferencia del redondeo va a la primera
--    invitación para que la suma sea exacta (antes se perdía, p. ej. 3 × 33,33 = 99,99).
-- 3. Volver a firmar: un participante cuya parte ha aumentado puede firmar otra vez a mano.
--    Se conservan todas las firmas (historial); la del depositario sigue siendo única.

CREATE OR REPLACE FUNCTION public.respond_share_waiver(p_share_id uuid, p_accept boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_share record;
  v_ticket record;
  v_new_invite_id uuid;
  v_pct_text text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_share
  from public.ownership_shares
  where id = p_share_id and user_id = v_user_id and waiver_requested = true
  for update;

  if not found then
    raise exception 'Solicitud de renuncia no encontrada o no autorizada';
  end if;

  select * into v_ticket from public.tickets where id = v_share.ticket_id;
  v_pct_text := regexp_replace(trim(to_char(v_share.percentage, 'FM990.99')), '\.$', '');

  if p_accept then
    -- Poner cuota del participante en RENUNCIADA y 0%
    update public.ownership_shares
    set status = 'RENUNCIADA', percentage = 0.00, waiver_requested = false, updated_at = now()
    where id = v_share.id;

    -- v1.35.0: igual que en la renuncia voluntaria, se crea otra invitación del mismo porcentaje
    -- (el propietario puede compartirla, recuperarla o repartirla); si ya se comprobó, vuelve al propietario.
    if v_share.percentage > 0 and not public.is_ticket_sharing_closed(v_ticket.id) then
      v_new_invite_id := public.create_regenerated_invite(
        v_ticket.id, v_ticket.owner_id, v_share.percentage, null, 'RENUNCIADA'
      );
    else
      update public.ownership_shares
      set percentage = percentage + v_share.percentage, updated_at = now()
      where ticket_id = v_ticket.id and user_id = v_ticket.owner_id and role = 'PROPIETARIO';
    end if;

    -- Auditoría
    insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
    values (
      v_ticket.id, v_user_id, v_ticket.owner_id, 'SOLICITUD_RENUNCIA_ACEPTADA', v_share.percentage,
      jsonb_build_object('share_id', p_share_id, 'regenerated_invite_id', v_new_invite_id)
    );

    -- Notificar al propietario
    insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
    values (
      v_ticket.owner_id, v_ticket.id, 'WAIVER_ACCEPTED',
      'Renuncia aceptada',
      case when v_new_invite_id is not null then
        'El participante ha aceptado renunciar a su participación del ' || v_pct_text || '% en el décimo '
          || v_ticket.number || '. Tienes otra del mismo porcentaje lista para compartir con otra persona.'
      else
        'El participante ha aceptado la renuncia a su participación de ' || v_pct_text || '% en el décimo ' || v_ticket.number
      end,
      '/billete/' || v_ticket.id
    );
  else
    -- Cancelar solicitud de renuncia
    update public.ownership_shares
    set waiver_requested = false, updated_at = now()
    where id = v_share.id;

    -- Auditoría
    insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
    values (
      v_ticket.id, v_user_id, v_ticket.owner_id, 'SOLICITUD_RENUNCIA_RECHAZADA', v_share.percentage,
      jsonb_build_object('share_id', p_share_id)
    );

    -- Notificar al propietario
    insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
    values (
      v_ticket.owner_id, v_ticket.id, 'WAIVER_REJECTED',
      'Renuncia rechazada',
      'El participante ha declinado renunciar a su participación en el décimo ' || v_ticket.number,
      '/billete/' || v_ticket.id
    );
  end if;

  return true;
end;
$function$;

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
  v_first_extra numeric(5,2) := 0;
  v_part numeric(5,2);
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
    -- v1.35.0: sin el propietario, la diferencia del redondeo va a la primera invitación (suma exacta)
    v_first_extra := v_total_avail - (v_base_part * p_parts_count);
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

    v_part := v_base_part + case when v_i = 1 then v_first_extra else 0 end;

    insert into public.pending_invites (
      ticket_id, created_by, label, percentage, short_code, status
    ) values (
      p_ticket_id, v_user_id, 'Parte ' || (v_i + (case when p_owner_participates then 1 else 0 end)),
      v_part, v_short_code, 'PENDIENTE'
    ) returning id into v_new_invite_id;

    v_created_codes := v_created_codes || jsonb_build_object(
      'invite_id', v_new_invite_id,
      'short_code', v_short_code,
      'percentage', v_part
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

alter table public.ticket_handwritten_signatures
  drop constraint if exists ticket_handwritten_signatures_ticket_id_signer_user_id_sign_key;

create unique index if not exists ticket_handwritten_signatures_custodian_unique
  on public.ticket_handwritten_signatures (ticket_id, signer_user_id)
  where signer_role = 'custodian';

create index if not exists ticket_handwritten_signatures_participation_idx
  on public.ticket_handwritten_signatures (participation_id, signed_at);

CREATE OR REPLACE FUNCTION public.guard_client_handwritten_signature_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_share record;
  v_last_signed_pct numeric;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  NEW.signer_user_id := v_uid;
  NEW.signed_at := now();

  if NEW.signer_role = 'participant' then
    select id, percentage into v_share
    from public.ownership_shares
    where ticket_id = NEW.ticket_id
      and user_id = v_uid
      and status = 'ACEPTADA'
      and (NEW.participation_id is null or id = NEW.participation_id)
    order by updated_at desc nulls last
    limit 1;
    if not found then
      raise exception 'Solo puedes firmar una participación aceptada propia' using errcode = '42501';
    end if;
    NEW.participation_id := v_share.id;

    -- v1.35.0: solo se vuelve a firmar si la participación ha aumentado desde la última firma
    if exists (
      select 1 from public.ticket_handwritten_signatures
      where participation_id = v_share.id and signer_role = 'participant'
    ) then
      select ev.share_percentage into v_last_signed_pct
      from public.ticket_legal_events ev
      where ev.participation_id = v_share.id
        and ev.event_type in ('PARTICIPATION_SIGNED', 'HANDWRITTEN_PARTICIPATION_SIGNED')
      order by ev.created_at desc
      limit 1;

      if v_last_signed_pct is null or v_share.percentage <= v_last_signed_pct then
        raise exception 'Ya has firmado esta participación' using errcode = '42501';
      end if;
    end if;
  else
    NEW.participation_id := null;
  end if;

  return NEW;
end;
$function$;

-- ROLLBACK:
-- (No borra firmas; si hay varias firmas a mano de una misma persona en un décimo, antes de
--  restaurar la restricción única hay que conservar solo la más antigua de cada una, lo que
--  eliminaría las firmas nuevas de esas participaciones.)
-- drop index if exists public.ticket_handwritten_signatures_participation_idx;
-- drop index if exists public.ticket_handwritten_signatures_custodian_unique;
-- alter table public.ticket_handwritten_signatures
--   add constraint ticket_handwritten_signatures_ticket_id_signer_user_id_sign_key
--   unique (ticket_id, signer_user_id, signer_role);
--
-- CREATE OR REPLACE FUNCTION public.guard_client_handwritten_signature_insert()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_uid uuid := auth.uid();
--   v_share_id uuid;
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--
--   NEW.signer_user_id := v_uid;
--   NEW.signed_at := now();
--
--   if NEW.signer_role = 'participant' then
--     select id into v_share_id
--     from public.ownership_shares
--     where ticket_id = NEW.ticket_id
--       and user_id = v_uid
--       and status = 'ACEPTADA'
--       and (NEW.participation_id is null or id = NEW.participation_id)
--     order by updated_at desc nulls last
--     limit 1;
--     if not found then
--       raise exception 'Solo puedes firmar una participación aceptada propia' using errcode = '42501';
--     end if;
--     NEW.participation_id := v_share_id;
--   else
--     NEW.participation_id := null;
--   end if;
--
--   return NEW;
-- end;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.respond_share_waiver(p_share_id uuid, p_accept boolean)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_share record;
--   v_ticket record;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--
--   select * into v_share
--   from public.ownership_shares
--   where id = p_share_id and user_id = v_user_id and waiver_requested = true
--   for update;
--
--   if not found then
--     raise exception 'Solicitud de renuncia no encontrada o no autorizada';
--   end if;
--
--   select * into v_ticket from public.tickets where id = v_share.ticket_id;
--
--   if p_accept then
--     -- Reintegrar porcentaje al propietario
--     update public.ownership_shares
--     set percentage = percentage + v_share.percentage, updated_at = now()
--     where ticket_id = v_ticket.id and user_id = v_ticket.owner_id and role = 'PROPIETARIO';
--
--     -- Poner cuota del participante en RENUNCIADA y 0%
--     update public.ownership_shares
--     set status = 'RENUNCIADA', percentage = 0.00, waiver_requested = false, updated_at = now()
--     where id = v_share.id;
--
--     -- Auditoría
--     insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
--     values (
--       v_ticket.id, v_user_id, v_ticket.owner_id, 'SOLICITUD_RENUNCIA_ACEPTADA', v_share.percentage,
--       jsonb_build_object('share_id', p_share_id)
--     );
--
--     -- Notificar al propietario
--     insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--     values (
--       v_ticket.owner_id, v_ticket.id, 'WAIVER_ACCEPTED',
--       'Renuncia aceptada',
--       'El participante ha aceptado la renuncia a su participación de ' || v_share.percentage || '% en el décimo ' || v_ticket.number,
--       '/billete/' || v_ticket.id
--     );
--   else
--     -- Cancelar solicitud de renuncia
--     update public.ownership_shares
--     set waiver_requested = false, updated_at = now()
--     where id = v_share.id;
--
--     -- Auditoría
--     insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
--     values (
--       v_ticket.id, v_user_id, v_ticket.owner_id, 'SOLICITUD_RENUNCIA_RECHAZADA', v_share.percentage,
--       jsonb_build_object('share_id', p_share_id)
--     );
--
--     -- Notificar al propietario
--     insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--     values (
--       v_ticket.owner_id, v_ticket.id, 'WAIVER_REJECTED',
--       'Renuncia rechazada',
--       'El participante ha declinado renunciar a su participación en el décimo ' || v_ticket.number,
--       '/billete/' || v_ticket.id
--     );
--   end if;
--
--   return true;
-- end;
-- $function$;
--
-- Definición anterior de create_equal_split_participations (la de 20261206090000_sharing_rules_equal_split_regenerate):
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
