-- =============================================================================
-- Migración: 20261202100200_custody_notification_rpcs_and_insert_policy.sql
-- Propósito:
--   1. notify_custody_signed(): el depositario avisa a los partícipes de que ha
--      firmado la custodia (digital o manuscrita). Comprueba que la firma existe
--      con ese código de verificación y no duplica avisos. Mismos textos que la
--      app enviaba hasta ahora (tipo CUSTODY_CERTIFIED).
--   2. request_custody_signature(): un partícipe pide al depositario que firme
--      la custodia (tipo CUSTODY_SIGN_REQUEST). Mismo texto que antes.
--   3. Cierra la política notifications_insert (antes WITH CHECK (true)).
--      Transitorio: se siguen admitiendo inserts directos de esos dos tipos
--      entre usuarios relacionados con el mismo décimo, para que las apps aún
--      no actualizadas sigan enviando sus avisos. Retirar en una release
--      posterior dejando solo `user_id = auth.uid()`.
--   Las RPC SECURITY DEFINER existentes (invitaciones, renuncias, premios...)
--   no se ven afectadas: se ejecutan como postgres, que ignora RLS.
-- =============================================================================

create or replace function public.is_user_related_to_ticket(p_ticket_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select p_ticket_id is not null and p_user_id is not null and (
    exists (select 1 from public.tickets where id = p_ticket_id and owner_id = p_user_id)
    or exists (
      select 1 from public.ownership_shares
      where ticket_id = p_ticket_id and user_id = p_user_id and status = 'ACEPTADA'
    )
  );
$$;

revoke all on function public.is_user_related_to_ticket(uuid, uuid) from public, anon;
grant execute on function public.is_user_related_to_ticket(uuid, uuid) to authenticated, service_role;

create or replace function public.notify_custody_signed(
  p_ticket_id uuid,
  p_method text,
  p_verification_code text
)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $function$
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

  -- Idempotencia: una firma solo genera un aviso por partícipe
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
    v_body := 'El depositario ha certificado con certificado digital la custodia del décimo #' ||
      coalesce(v_ticket.number, '') || ' (' || coalesce(v_ticket.draw_name, '') || ').';
  else
    v_title := 'Décimo firmado por el depositario';
    v_body := 'El depositario ha firmado de forma manuscrita la custodia del décimo #' ||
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

revoke all on function public.notify_custody_signed(uuid, text, text) from public, anon;
grant execute on function public.notify_custody_signed(uuid, text, text) to authenticated;

create or replace function public.request_custody_signature(p_ticket_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth
as $function$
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

  -- Si ya hay una solicitud suya sin leer, no se duplica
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
    'Solicitud de firma legal · Décimo #' || coalesce(v_ticket.number, ''),
    coalesce(v_requester_name, 'Un partícipe') ||
      ' solicita que certifiques legalmente la custodia del décimo #' || coalesce(v_ticket.number, '') || '.',
    '/billetes/' || p_ticket_id || '?tab=certification',
    jsonb_build_object('ticket_id', p_ticket_id, 'tab', 'certification', 'requested_by', v_uid)
  );

  return true;
end;
$function$;

revoke all on function public.request_custody_signature(uuid) from public, anon;
grant execute on function public.request_custody_signature(uuid) to authenticated;

drop policy if exists "notifications_insert" on public.notifications;
create policy "notifications_insert" on public.notifications
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or (
      -- TRANSITORIO: apps no actualizadas que aún insertan avisos de firma
      type in ('CUSTODY_CERTIFIED', 'CUSTODY_SIGN_REQUEST')
      and public.is_user_related_to_ticket(ticket_id, auth.uid())
      and public.is_user_related_to_ticket(ticket_id, user_id)
    )
  );

notify pgrst, 'reload schema';

-- =============================================================================
-- ROLLBACK:
-- DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
-- CREATE POLICY "notifications_insert" ON public.notifications
--   FOR INSERT TO authenticated WITH CHECK (true);
-- DROP FUNCTION IF EXISTS public.request_custody_signature(uuid);
-- DROP FUNCTION IF EXISTS public.notify_custody_signed(uuid, text, text);
-- DROP FUNCTION IF EXISTS public.is_user_related_to_ticket(uuid, uuid);
-- NOTIFY pgrst, 'reload schema';
--
-- (Si se revierte, volver también a la versión anterior del cliente, que
--  insertaba los avisos de firma directamente.) No se borran datos.
-- =============================================================================
