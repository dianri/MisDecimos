-- v1.17.1 · Quita el «#» delante del número de décimo en los textos de 5 avisos del servidor:
--   solicitud de firma legal (título y cuerpo), custodia certificada digital y manuscrita, y renuncia voluntaria.
-- Solo cambian las cadenas de texto; la lógica, permisos (EXECUTE a authenticated/service_role) y
-- el envío Web Push (trigger sobre notifications) no se modifican.

CREATE OR REPLACE FUNCTION public.notify_custody_signed(p_ticket_id uuid, p_method text, p_verification_code text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_ticket record;
  v_signature_exists boolean := false;
  v_title text;
  v_body text;
  v_count integer := 0;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  if p_method is null or p_method not in ('digital', 'handwritten') then
    raise exception 'Método de firma no válido';
  end if;

  if p_verification_code is null or btrim(p_verification_code) = '' then
    raise exception 'Falta el código de verificación de la firma';
  end if;

  select id, owner_id, number, draw_name into v_ticket
  from public.tickets where id = p_ticket_id;
  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  if v_ticket.owner_id <> v_uid then
    raise exception 'Solo el depositario puede notificar la firma de custodia';
  end if;

  if p_method = 'digital' then
    select exists (
      select 1 from public.ticket_certifications
      where ticket_id = p_ticket_id
        and custodian_user_id = v_uid
        and verification_code = p_verification_code
    ) into v_signature_exists;
  else
    select exists (
      select 1 from public.ticket_handwritten_signatures
      where ticket_id = p_ticket_id
        and signer_user_id = v_uid
        and signer_role = 'custodian'
        and verification_code = p_verification_code
    ) into v_signature_exists;
  end if;

  if not v_signature_exists then
    raise exception 'No existe una firma de custodia con ese código de verificación';
  end if;

  if exists (
    select 1 from public.notifications
    where ticket_id = p_ticket_id
      and type = 'CUSTODY_CERTIFIED'
      and metadata->>'verification_code' = p_verification_code
  ) then
    return 0;
  end if;

  if p_method = 'digital' then
    v_title := 'Décimo certificado digitalmente';
    v_body := 'El depositario ha certificado con certificado digital la custodia del décimo ' ||
      coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
  else
    v_title := 'Décimo firmado por el depositario';
    v_body := 'El depositario ha firmado de forma manuscrita la custodia del décimo ' ||
      coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
  end if;

  insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
  select distinct
    s.user_id,
    p_ticket_id,
    'CUSTODY_CERTIFIED',
    v_title,
    v_body,
    '/billetes/' || p_ticket_id || '?tab=certification',
    jsonb_build_object(
      'ticket_id', p_ticket_id,
      'tab', 'certification',
      'signature_method', p_method,
      'verification_code', p_verification_code
    )
  from public.ownership_shares s
  where s.ticket_id = p_ticket_id
    and upper(coalesce(s.status, '')) in ('ACEPTADA', 'ACCEPTED')
    and s.user_id is not null
    and s.user_id <> v_uid
    and upper(coalesce(s.role, '')) <> 'PROPIETARIO';

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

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

  -- Obtener nombre del participante para la notificación y auditoría
  select coalesce(display_name, email, 'Un participante') into v_participant_name
  from public.profiles
  where id = v_user_id;

  -- 4. Reintegrar el porcentaje íntegro a la cuota del propietario
  update public.ownership_shares
  set percentage = percentage + v_restored_percentage,
      updated_at = now()
  where ticket_id = v_ticket.id
    and user_id = v_ticket.owner_id
    and role = 'PROPIETARIO';

  -- 5. Marcar la cuota del participante como RENUNCIADA con 0.00%
  update public.ownership_shares
  set status = 'RENUNCIADA',
      percentage = 0.00,
      waiver_requested = false,
      updated_at = now()
  where id = v_share.id;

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
      'participant_name', v_participant_name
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
    v_participant_name || ' ha renunciado a su participación del ' || trim(to_char(v_restored_percentage, '990.99')) || '% en el décimo ' || v_ticket.number || '. El porcentaje ha vuelto a tu custodia.',
    '/billetes/' || v_ticket.id
  );

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_custody_signature(p_ticket_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_ticket record;
  v_requester_name text;
begin
  if v_uid is null then
    raise exception 'No autenticado';
  end if;

  select id, owner_id, number into v_ticket from public.tickets where id = p_ticket_id;
  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  if v_ticket.owner_id = v_uid then
    raise exception 'El depositario no puede solicitarse la firma a sí mismo';
  end if;

  if not exists (
    select 1 from public.ownership_shares
    where ticket_id = p_ticket_id and user_id = v_uid and status = 'ACEPTADA'
  ) then
    raise exception 'Solo un partícipe con participación aceptada puede solicitar la firma';
  end if;

  if exists (
    select 1 from public.notifications
    where user_id = v_ticket.owner_id
      and ticket_id = p_ticket_id
      and type = 'CUSTODY_SIGN_REQUEST'
      and is_read = false
      and metadata->>'requested_by' = v_uid::text
  ) then
    return false;
  end if;

  select coalesce(
    nullif(btrim(p.display_name), ''),
    nullif(split_part(coalesce(p.email, u.email, ''), '@', 1), ''),
    'Un partícipe'
  )
  into v_requester_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = v_uid;

  insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
  values (
    v_ticket.owner_id,
    p_ticket_id,
    'CUSTODY_SIGN_REQUEST',
    'Solicitud de firma legal · Décimo ' || coalesce(v_ticket.number, ''),
    coalesce(v_requester_name, 'Un partícipe') ||
      ' solicita que certifiques legalmente la custodia del décimo ' || coalesce(v_ticket.number, '') || '.',
    '/billetes/' || p_ticket_id || '?tab=certification',
    jsonb_build_object('ticket_id', p_ticket_id, 'tab', 'certification', 'requested_by', v_uid)
  );

  return true;
end;
$function$;

-- ROLLBACK: (definiciones anteriores completas copiadas de producción con pg_get_functiondef; no afecta a datos)
-- CREATE OR REPLACE FUNCTION public.notify_custody_signed(p_ticket_id uuid, p_method text, p_verification_code text)
--  RETURNS integer
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_uid uuid := auth.uid();
--   v_ticket record;
--   v_signature_exists boolean := false;
--   v_title text;
--   v_body text;
--   v_count integer := 0;
-- begin
--   if v_uid is null then
--     raise exception 'No autenticado';
--   end if;
--
--   if p_method is null or p_method not in ('digital', 'handwritten') then
--     raise exception 'Método de firma no válido';
--   end if;
--
--   if p_verification_code is null or btrim(p_verification_code) = '' then
--     raise exception 'Falta el código de verificación de la firma';
--   end if;
--
--   select id, owner_id, number, draw_name into v_ticket
--   from public.tickets where id = p_ticket_id;
--   if not found then
--     raise exception 'Décimo no encontrado';
--   end if;
--
--   if v_ticket.owner_id <> v_uid then
--     raise exception 'Solo el depositario puede notificar la firma de custodia';
--   end if;
--
--   if p_method = 'digital' then
--     select exists (
--       select 1 from public.ticket_certifications
--       where ticket_id = p_ticket_id
--         and custodian_user_id = v_uid
--         and verification_code = p_verification_code
--     ) into v_signature_exists;
--   else
--     select exists (
--       select 1 from public.ticket_handwritten_signatures
--       where ticket_id = p_ticket_id
--         and signer_user_id = v_uid
--         and signer_role = 'custodian'
--         and verification_code = p_verification_code
--     ) into v_signature_exists;
--   end if;
--
--   if not v_signature_exists then
--     raise exception 'No existe una firma de custodia con ese código de verificación';
--   end if;
--
--   if exists (
--     select 1 from public.notifications
--     where ticket_id = p_ticket_id
--       and type = 'CUSTODY_CERTIFIED'
--       and metadata->>'verification_code' = p_verification_code
--   ) then
--     return 0;
--   end if;
--
--   if p_method = 'digital' then
--     v_title := 'Décimo certificado digitalmente';
--     v_body := 'El depositario ha certificado con certificado digital la custodia del décimo #' ||
--       coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
--   else
--     v_title := 'Décimo firmado por el depositario';
--     v_body := 'El depositario ha firmado de forma manuscrita la custodia del décimo #' ||
--       coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
--   end if;
--
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
--   select distinct
--     s.user_id,
--     p_ticket_id,
--     'CUSTODY_CERTIFIED',
--     v_title,
--     v_body,
--     '/billetes/' || p_ticket_id || '?tab=certification',
--     jsonb_build_object(
--       'ticket_id', p_ticket_id,
--       'tab', 'certification',
--       'signature_method', p_method,
--       'verification_code', p_verification_code
--     )
--   from public.ownership_shares s
--   where s.ticket_id = p_ticket_id
--     and upper(coalesce(s.status, '')) in ('ACEPTADA', 'ACCEPTED')
--     and s.user_id is not null
--     and s.user_id <> v_uid
--     and upper(coalesce(s.role, '')) <> 'PROPIETARIO';
--
--   get diagnostics v_count = row_count;
--   return v_count;
-- end;
-- $function$;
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
--   -- 1. Verificar autenticación
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--
--   -- 2. Bloquear y verificar la cuota del participante
--   select * into v_share
--   from public.ownership_shares
--   where id = p_share_id
--   for update;
--
--   if not found then
--     raise exception 'Participación no encontrada';
--   end if;
--
--   if v_share.user_id <> v_user_id then
--     raise exception 'No tienes permisos para renunciar a esta participación';
--   end if;
--
--   if v_share.role <> 'PARTICIPANTE' then
--     raise exception 'Solo un participante puede renunciar voluntariamente a su cuota';
--   end if;
--
--   if v_share.status <> 'ACEPTADA' or coalesce(v_share.percentage, 0) <= 0 then
--     raise exception 'La participación no se encuentra en estado activa o no tiene porcentaje';
--   end if;
--
--   -- 3. Bloquear y verificar el décimo asociado
--   select * into v_ticket
--   from public.tickets
--   where id = v_share.ticket_id
--   for update;
--
--   if not found then
--     raise exception 'Décimo asociado no encontrado';
--   end if;
--
--   if v_ticket.status = 'LIQUIDADO' then
--     raise exception 'No se puede renunciar a una participación de un décimo ya liquidado';
--   end if;
--
--   if v_ticket.status = 'VALIDADO' and coalesce(v_ticket.prize_amount_cents, 0) > 0 then
--     raise exception 'No se puede renunciar a una participación de un décimo premiado pendiente de cobro';
--   end if;
--
--   v_restored_percentage := v_share.percentage;
--
--   -- Obtener nombre del participante para la notificación y auditoría
--   select coalesce(display_name, email, 'Un participante') into v_participant_name
--   from public.profiles
--   where id = v_user_id;
--
--   -- 4. Reintegrar el porcentaje íntegro a la cuota del propietario
--   update public.ownership_shares
--   set percentage = percentage + v_restored_percentage,
--       updated_at = now()
--   where ticket_id = v_ticket.id
--     and user_id = v_ticket.owner_id
--     and role = 'PROPIETARIO';
--
--   -- 5. Marcar la cuota del participante como RENUNCIADA con 0.00%
--   update public.ownership_shares
--   set status = 'RENUNCIADA',
--       percentage = 0.00,
--       waiver_requested = false,
--       updated_at = now()
--   where id = v_share.id;
--
--   -- 6. Insertar registro inmutable en auditoría
--   insert into public.audit_events (
--     ticket_id,
--     actor_id,
--     target_user_id,
--     action,
--     percentage,
--     metadata
--   )
--   values (
--     v_ticket.id,
--     v_user_id,
--     v_ticket.owner_id,
--     'RENUNCIA_VOLUNTARIA_PARTICIPANTE',
--     v_restored_percentage,
--     jsonb_build_object(
--       'share_id', p_share_id,
--       'restored_percentage', v_restored_percentage,
--       'ticket_number', v_ticket.number,
--       'participant_name', v_participant_name
--     )
--   );
--
--   -- 7. Notificar al propietario y activar Web Push
--   insert into public.notifications (
--     user_id,
--     ticket_id,
--     type,
--     title,
--     body,
--     action_url
--   )
--   values (
--     v_ticket.owner_id,
--     v_ticket.id,
--     'PARTICIPANT_WAIVED',
--     'Renuncia voluntaria de cuota',
--     v_participant_name || ' ha renunciado a su participación del ' || trim(to_char(v_restored_percentage, '990.99')) || '% en el décimo #' || v_ticket.number || '. El porcentaje ha vuelto a tu custodia.',
--     '/billetes/' || v_ticket.id
--   );
--
--   return true;
-- end;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.request_custody_signature(p_ticket_id uuid)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_uid uuid := auth.uid();
--   v_ticket record;
--   v_requester_name text;
-- begin
--   if v_uid is null then
--     raise exception 'No autenticado';
--   end if;
--
--   select id, owner_id, number into v_ticket from public.tickets where id = p_ticket_id;
--   if not found then
--     raise exception 'Décimo no encontrado';
--   end if;
--
--   if v_ticket.owner_id = v_uid then
--     raise exception 'El depositario no puede solicitarse la firma a sí mismo';
--   end if;
--
--   if not exists (
--     select 1 from public.ownership_shares
--     where ticket_id = p_ticket_id and user_id = v_uid and status = 'ACEPTADA'
--   ) then
--     raise exception 'Solo un partícipe con participación aceptada puede solicitar la firma';
--   end if;
--
--   if exists (
--     select 1 from public.notifications
--     where user_id = v_ticket.owner_id
--       and ticket_id = p_ticket_id
--       and type = 'CUSTODY_SIGN_REQUEST'
--       and is_read = false
--       and metadata->>'requested_by' = v_uid::text
--   ) then
--     return false;
--   end if;
--
--   select coalesce(
--     nullif(btrim(p.display_name), ''),
--     nullif(split_part(coalesce(p.email, u.email, ''), '@', 1), ''),
--     'Un partícipe'
--   )
--   into v_requester_name
--   from auth.users u
--   left join public.profiles p on p.id = u.id
--   where u.id = v_uid;
--
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
--   values (
--     v_ticket.owner_id,
--     p_ticket_id,
--     'CUSTODY_SIGN_REQUEST',
--     'Solicitud de firma legal · Décimo #' || coalesce(v_ticket.number, ''),
--     coalesce(v_requester_name, 'Un partícipe') ||
--       ' solicita que certifiques legalmente la custodia del décimo #' || coalesce(v_ticket.number, '') || '.',
--     '/billetes/' || p_ticket_id || '?tab=certification',
--     jsonb_build_object('ticket_id', p_ticket_id, 'tab', 'certification', 'requested_by', v_uid)
--   );
--
--   return true;
-- end;
-- $function$;
