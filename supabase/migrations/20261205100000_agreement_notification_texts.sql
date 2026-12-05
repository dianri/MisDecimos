-- v1.27.0 · La sección «Certificación» pasa a llamarse «Acuerdo» y la «firma manuscrita», «firma táctil».
-- Solo cambian los textos de dos avisos del servidor (firma del propietario y solicitud de firma);
-- la lógica, los permisos y el envío Web Push no se modifican. Los avisos ya enviados conservan su texto.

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
    v_title := 'Acuerdo firmado con certificado digital';
    v_body := 'El propietario ha firmado con certificado digital el acuerdo del décimo ' ||
      coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
  else
    v_title := 'Acuerdo firmado por el propietario';
    v_body := 'El propietario ha firmado con firma táctil el acuerdo del décimo ' ||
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
    'Solicitud de firma del acuerdo · Décimo ' || coalesce(v_ticket.number, ''),
    coalesce(v_requester_name, 'Un partícipe') ||
      ' te pide que firmes el acuerdo del décimo ' || coalesce(v_ticket.number, '') || '.',
    '/billetes/' || p_ticket_id || '?tab=certification',
    jsonb_build_object('ticket_id', p_ticket_id, 'tab', 'certification', 'requested_by', v_uid)
  );

  return true;
end;
$function$;

-- ROLLBACK: (definiciones anteriores, copiadas de producción el 2026-12-05; no afecta a datos)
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
--     v_body := 'El depositario ha certificado con certificado digital la custodia del décimo ' ||
--       coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
--   else
--     v_title := 'Décimo firmado por el depositario';
--     v_body := 'El depositario ha firmado de forma manuscrita la custodia del décimo ' ||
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
--     'Solicitud de firma legal · Décimo ' || coalesce(v_ticket.number, ''),
--     coalesce(v_requester_name, 'Un partícipe') ||
--       ' solicita que certifiques legalmente la custodia del décimo ' || coalesce(v_ticket.number, '') || '.',
--     '/billetes/' || p_ticket_id || '?tab=certification',
--     jsonb_build_object('ticket_id', p_ticket_id, 'tab', 'certification', 'requested_by', v_uid)
--   );
--
--   return true;
-- end;
-- $function$;
