-- v1.29.0 · La vista previa de una invitación devuelve el precio total del décimo y la cantidad
-- de décimos, para que el importe de la participación sea correcto con varios décimos del mismo
-- número (antes la app suponía 20 €). Solo cambia el JSON de la vista previa (p_confirm = false);
-- la aceptación, las validaciones y los permisos quedan igual.

CREATE OR REPLACE FUNCTION public.accept_pending_invite(p_code_or_token text, p_confirm boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_invite record;
  v_ticket record;
  v_owner_profile record;
  v_existing_share record;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  -- Buscar invitación
  select * into v_invite
  from public.pending_invites
  where (invite_token::text = p_code_or_token or short_code = p_code_or_token)
  limit 1;

  if not found then
    raise exception 'Código o token de invitación no válido';
  end if;

  if v_invite.status != 'PENDIENTE' then
    raise exception 'La invitación ya fue % y no puede aceptarse', v_invite.status;
  end if;

  -- Información del décimo
  select * into v_ticket from public.tickets where id = v_invite.ticket_id;
  select * into v_owner_profile from public.profiles where id = v_ticket.owner_id;

  -- Si es solo preview informativo
  if not p_confirm then
    return jsonb_build_object(
      'valid', true,
      'ticket_id', v_ticket.id,
      'number', v_ticket.number,
      'serie', v_ticket.serie,
      'fraccion', v_ticket.fraccion,
      'draw_name', v_ticket.draw_name,
      'draw_date', v_ticket.draw_date,
      'percentage', v_invite.percentage,
      'label', v_invite.label,
      'owner_name', coalesce(v_owner_profile.display_name, 'Propietario'),
      'short_code', v_invite.short_code,
      -- Importe total del décimo y cantidad de décimos (v1.29.0): la vista previa calcula
      -- el importe de la participación sobre el total real, no sobre un décimo de 20 €
      'ticket_price', v_ticket.ticket_price,
      'decimo_count', coalesce(v_ticket.decimo_count, 1)
    );
  end if;

  -- Validaciones de confirmación
  if v_user_id = v_ticket.owner_id then
    raise exception 'El propietario no puede aceptar su propia invitación';
  end if;

  select * into v_existing_share
  from public.ownership_shares
  where ticket_id = v_ticket.id and user_id = v_user_id;

  if found and v_existing_share.status = 'ACEPTADA' then
    raise exception 'Ya posees una participación activa en este décimo';
  end if;

  -- Insertar o actualizar share del participante
  insert into public.ownership_shares (
    ticket_id, user_id, percentage, role, status
  ) values (
    v_ticket.id, v_user_id, v_invite.percentage, 'PARTICIPANTE', 'ACEPTADA'
  )
  on conflict (ticket_id, user_id) do update set
    percentage = excluded.percentage,
    role = 'PARTICIPANTE',
    status = 'ACEPTADA',
    waiver_requested = false,
    updated_at = now();

  -- Marcar invitación aceptada
  update public.pending_invites
  set status = 'ACEPTADA',
      accepted_by_user_id = v_user_id,
      accepted_at = now(),
      updated_at = now()
  where id = v_invite.id;

  -- Auditoría
  insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
  values (
    v_ticket.id, v_user_id, v_ticket.owner_id, 'PARTICIPACION_ACEPTADA', v_invite.percentage,
    jsonb_build_object('invite_id', v_invite.id, 'short_code', v_invite.short_code)
  );

  -- Notificar al propietario
  insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
  values (
    v_ticket.owner_id, v_ticket.id, 'INVITE_ACCEPTED',
    'Participación aceptada',
    'Un participante ha aceptado la participación del ' || v_invite.percentage || '% en tu décimo ' || v_ticket.number,
    '/billete/' || v_ticket.id
  );

  return jsonb_build_object(
    'success', true,
    'ticket_id', v_ticket.id,
    'percentage', v_invite.percentage
  );
end;
$function$;

-- ROLLBACK:
-- Restaura la definición anterior (copiada de producción con pg_get_functiondef). No afecta a datos.
-- CREATE OR REPLACE FUNCTION public.accept_pending_invite(p_code_or_token text, p_confirm boolean DEFAULT false)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_invite record;
--   v_ticket record;
--   v_owner_profile record;
--   v_existing_share record;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--
--   -- Buscar invitación
--   select * into v_invite
--   from public.pending_invites
--   where (invite_token::text = p_code_or_token or short_code = p_code_or_token)
--   limit 1;
--
--   if not found then
--     raise exception 'Código o token de invitación no válido';
--   end if;
--
--   if v_invite.status != 'PENDIENTE' then
--     raise exception 'La invitación ya fue % y no puede aceptarse', v_invite.status;
--   end if;
--
--   -- Información del décimo
--   select * into v_ticket from public.tickets where id = v_invite.ticket_id;
--   select * into v_owner_profile from public.profiles where id = v_ticket.owner_id;
--
--   -- Si es solo preview informativo
--   if not p_confirm then
--     return jsonb_build_object(
--       'valid', true,
--       'ticket_id', v_ticket.id,
--       'number', v_ticket.number,
--       'serie', v_ticket.serie,
--       'fraccion', v_ticket.fraccion,
--       'draw_name', v_ticket.draw_name,
--       'draw_date', v_ticket.draw_date,
--       'percentage', v_invite.percentage,
--       'label', v_invite.label,
--       'owner_name', coalesce(v_owner_profile.display_name, 'Propietario'),
--       'short_code', v_invite.short_code
--     );
--   end if;
--
--   -- Validaciones de confirmación
--   if v_user_id = v_ticket.owner_id then
--     raise exception 'El propietario no puede aceptar su propia invitación';
--   end if;
--
--   select * into v_existing_share
--   from public.ownership_shares
--   where ticket_id = v_ticket.id and user_id = v_user_id;
--
--   if found and v_existing_share.status = 'ACEPTADA' then
--     raise exception 'Ya posees una participación activa en este décimo';
--   end if;
--
--   -- Insertar o actualizar share del participante
--   insert into public.ownership_shares (
--     ticket_id, user_id, percentage, role, status
--   ) values (
--     v_ticket.id, v_user_id, v_invite.percentage, 'PARTICIPANTE', 'ACEPTADA'
--   )
--   on conflict (ticket_id, user_id) do update set
--     percentage = excluded.percentage,
--     role = 'PARTICIPANTE',
--     status = 'ACEPTADA',
--     waiver_requested = false,
--     updated_at = now();
--
--   -- Marcar invitación aceptada
--   update public.pending_invites
--   set status = 'ACEPTADA',
--       accepted_by_user_id = v_user_id,
--       accepted_at = now(),
--       updated_at = now()
--   where id = v_invite.id;
--
--   -- Auditoría
--   insert into public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
--   values (
--     v_ticket.id, v_user_id, v_ticket.owner_id, 'PARTICIPACION_ACEPTADA', v_invite.percentage,
--     jsonb_build_object('invite_id', v_invite.id, 'short_code', v_invite.short_code)
--   );
--
--   -- Notificar al propietario
--   insert into public.notifications (user_id, ticket_id, type, title, body, action_url)
--   values (
--     v_ticket.owner_id, v_ticket.id, 'INVITE_ACCEPTED',
--     'Participación aceptada',
--     'Un participante ha aceptado la participación del ' || v_invite.percentage || '% en tu décimo ' || v_ticket.number,
--     '/billete/' || v_ticket.id
--   );
--
--   return jsonb_build_object(
--     'success', true,
--     'ticket_id', v_ticket.id,
--     'percentage', v_invite.percentage
--   );
-- end;
-- $function$;
