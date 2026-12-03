-- v1.18.4 · Avisos de cobro: marca de simulación e importes con formato español.
--
-- request_prize_payout_confirmation y request_payout_confirmation_reminder siguen igual, pero:
--   · si el premio del décimo es una simulación (tickets.check_source = 'simulacion'), el título
--     empieza por «🧪 Simulación: », el texto por «SIMULACIÓN, no es un premio real. » y
--     metadata.simulated = true (como los avisos de premio desde la v1.18.3);
--   · el importe se escribe en formato español (1.000,00 € en lugar de 1,000.00 €).

CREATE OR REPLACE FUNCTION public.request_prize_payout_confirmation(p_share_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_share record;
  v_ticket record;
  v_prop_prize_cents bigint;
  v_is_simulation boolean;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_share
  from public.ownership_shares
  where id = p_share_id
  for update;

  if not found then
    raise exception 'Participación no encontrada';
  end if;

  select * into v_ticket
  from public.tickets
  where id = v_share.ticket_id
  for update;

  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  -- Solo el propietario/custodio del décimo puede solicitar la confirmación de cobro
  if v_ticket.owner_id != v_user_id then
    raise exception 'Solo el custodio del décimo puede solicitar la confirmación de cobro';
  end if;

  if v_ticket.prize_amount_cents <= 0 then
    raise exception 'El décimo no tiene premio registrado';
  end if;

  if v_share.status != 'ACEPTADA' or v_share.percentage <= 0 then
    raise exception 'La participación no se encuentra aceptada o no tiene porcentaje';
  end if;

  if v_share.prize_paid_confirmed = true then
    raise exception 'Esta participación ya ha sido confirmada como cobrada';
  end if;

  v_is_simulation := coalesce(v_ticket.check_source, '') = 'simulacion';

  -- Calcular premio proporcional en céntimos
  v_prop_prize_cents := round((v_ticket.prize_amount_cents::numeric) * (v_share.percentage / 100.0));

  -- Actualizar registro en ownership_shares
  update public.ownership_shares
  set
    prize_payout_requested_at = now(),
    prize_payout_requested_by = v_user_id,
    updated_at = now()
  where id = p_share_id;

  -- Registrar en auditoría
  insert into public.audit_events (
    ticket_id,
    actor_id,
    target_user_id,
    action,
    percentage,
    metadata
  ) values (
    v_ticket.id,
    v_user_id,
    v_share.user_id,
    'SOLICITUD_CONFIRMACION_COBRO',
    v_share.percentage,
    jsonb_build_object(
      'share_id', v_share.id,
      'prize_amount_cents', v_ticket.prize_amount_cents,
      'proportional_prize_cents', v_prop_prize_cents,
      'requested_at', now()
    )
  );

  -- Notificar al cotitular (dispara Web Push nativo mediante trigger)
  insert into public.notifications (
    user_id,
    ticket_id,
    type,
    title,
    body,
    action_url,
    metadata
  ) values (
    v_share.user_id,
    v_ticket.id,
    'PAYOUT_REMINDER',
    case when v_is_simulation then '🧪 Simulación: ' else '' end || 'Solicitud de confirmación de cobro',
    case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
    'El custodio del décimo Nº ' || v_ticket.number || ' te solicita confirmar si has recibido tu parte del premio (' ||
      translate(to_char(v_prop_prize_cents / 100.0, 'FM999G999G990D00'), ',.', '.,') || ' €).',
    '/billete/' || v_ticket.id,
    jsonb_build_object(
      'ticket_id', v_ticket.id,
      'share_id', v_share.id,
      'proportional_prize_cents', v_prop_prize_cents,
      'simulated', v_is_simulation
    )
  );

  return jsonb_build_object(
    'success', true,
    'share_id', p_share_id,
    'requested_at', now(),
    'proportional_prize_cents', v_prop_prize_cents
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_payout_confirmation_reminder(p_ticket_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_user_id uuid;
  v_ticket record;
  v_is_owner boolean;
  v_participant_record record;
  v_pending_count int := 0;
  v_is_simulation boolean;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'No autenticado';
  end if;

  select * into v_ticket from public.tickets where id = p_ticket_id;
  if not found then
    raise exception 'Décimo no encontrado';
  end if;

  if v_ticket.prize_amount_cents <= 0 then
    raise exception 'El décimo no tiene premio a liquidar';
  end if;

  v_is_owner := (v_ticket.owner_id = v_user_id);
  v_is_simulation := coalesce(v_ticket.check_source, '') = 'simulacion';

  if v_is_owner then
    -- Recordatorio del propietario a los participantes pendientes
    for v_participant_record in
      select s.*, p.display_name
      from public.ownership_shares s
      left join public.profiles p on p.id = s.user_id
      where s.ticket_id = p_ticket_id
        and s.role = 'PARTICIPANTE'
        and s.status = 'ACEPTADA'
        and s.percentage > 0
        and s.prize_paid_confirmed = false
    loop
      v_pending_count := v_pending_count + 1;

      -- Notificación al participante
      insert into public.notifications (
        user_id, ticket_id, type, title, body, action_url, metadata
      ) values (
        v_participant_record.user_id,
        p_ticket_id,
        'PAYOUT_REMINDER',
        case when v_is_simulation then '🧪 Simulación: ' else '' end || 'Recordatorio de cobro de premio',
        case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
        'El custodio del décimo Nº ' || v_ticket.number || ' te solicita confirmar si has recibido tu parte del premio (' ||
          translate(to_char((v_ticket.prize_amount_cents / 100.0) * (v_participant_record.percentage / 100.0), 'FM999G999G990D00'), ',.', '.,') || ' €).',
        '/billete/' || p_ticket_id,
        jsonb_build_object('share_id', v_participant_record.id, 'simulated', v_is_simulation)
      );
    end loop;

    -- Auditoría
    insert into public.audit_events (
      ticket_id, actor_id, action, metadata
    ) values (
      p_ticket_id,
      v_user_id,
      'SOLICITUD_VALIDAR_COBRO',
      jsonb_build_object('recipient_role', 'PARTICIPANTES', 'pending_count', v_pending_count)
    );
  else
    -- Un participante notifica al propietario sobre el premio
    insert into public.notifications (
      user_id, ticket_id, type, title, body, action_url, metadata
    ) values (
      v_ticket.owner_id,
      p_ticket_id,
      'PAYOUT_REMINDER',
      case when v_is_simulation then '🧪 Simulación: ' else '' end || 'Solicitud de cobro de premio',
      case when v_is_simulation then 'SIMULACIÓN, no es un premio real. ' else '' end ||
      'Un cotitular del décimo Nº ' || v_ticket.number || ' ha consultado el estado de liquidación del premio.',
      '/billete/' || p_ticket_id,
      jsonb_build_object('requested_by', v_user_id, 'simulated', v_is_simulation)
    );

    -- Auditoría
    insert into public.audit_events (
      ticket_id, actor_id, target_user_id, action, metadata
    ) values (
      p_ticket_id,
      v_user_id,
      v_ticket.owner_id,
      'SOLICITUD_VALIDAR_COBRO',
      jsonb_build_object('recipient_role', 'PROPIETARIO')
    );
  end if;

  return true;
end;
$function$;

-- ROLLBACK: (no borra datos; los avisos ya creados conservan su texto)
-- CREATE OR REPLACE FUNCTION public.request_prize_payout_confirmation(p_share_id uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_share record;
--   v_ticket record;
--   v_prop_prize_cents bigint;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--
--   select * into v_share
--   from public.ownership_shares
--   where id = p_share_id
--   for update;
--
--   if not found then
--     raise exception 'Participación no encontrada';
--   end if;
--
--   select * into v_ticket
--   from public.tickets
--   where id = v_share.ticket_id
--   for update;
--
--   if not found then
--     raise exception 'Décimo no encontrado';
--   end if;
--
--   -- Solo el propietario/custodio del décimo puede solicitar la confirmación de cobro
--   if v_ticket.owner_id != v_user_id then
--     raise exception 'Solo el custodio del décimo puede solicitar la confirmación de cobro';
--   end if;
--
--   if v_ticket.prize_amount_cents <= 0 then
--     raise exception 'El décimo no tiene premio registrado';
--   end if;
--
--   if v_share.status != 'ACEPTADA' or v_share.percentage <= 0 then
--     raise exception 'La participación no se encuentra aceptada o no tiene porcentaje';
--   end if;
--
--   if v_share.prize_paid_confirmed = true then
--     raise exception 'Esta participación ya ha sido confirmada como cobrada';
--   end if;
--
--   -- Calcular premio proporcional en céntimos
--   v_prop_prize_cents := round((v_ticket.prize_amount_cents::numeric) * (v_share.percentage / 100.0));
--
--   -- Actualizar registro en ownership_shares
--   update public.ownership_shares
--   set
--     prize_payout_requested_at = now(),
--     prize_payout_requested_by = v_user_id,
--     updated_at = now()
--   where id = p_share_id;
--
--   -- Registrar en auditoría
--   insert into public.audit_events (
--     ticket_id,
--     actor_id,
--     target_user_id,
--     action,
--     percentage,
--     metadata
--   ) values (
--     v_ticket.id,
--     v_user_id,
--     v_share.user_id,
--     'SOLICITUD_CONFIRMACION_COBRO',
--     v_share.percentage,
--     jsonb_build_object(
--       'share_id', v_share.id,
--       'prize_amount_cents', v_ticket.prize_amount_cents,
--       'proportional_prize_cents', v_prop_prize_cents,
--       'requested_at', now()
--     )
--   );
--
--   -- Notificar al cotitular (dispara Web Push nativo mediante trigger)
--   insert into public.notifications (
--     user_id,
--     ticket_id,
--     type,
--     title,
--     body,
--     action_url,
--     metadata
--   ) values (
--     v_share.user_id,
--     v_ticket.id,
--     'PAYOUT_REMINDER',
--     'Solicitud de confirmación de cobro',
--     'El custodio del décimo Nº ' || v_ticket.number || ' te solicita confirmar si has recibido tu parte del premio (' ||
--       to_char(v_prop_prize_cents / 100.0, 'FM999G999G999D00') || ' €).',
--     '/billete/' || v_ticket.id,
--     jsonb_build_object(
--       'ticket_id', v_ticket.id,
--       'share_id', v_share.id,
--       'proportional_prize_cents', v_prop_prize_cents
--     )
--   );
--
--   return jsonb_build_object(
--     'success', true,
--     'share_id', p_share_id,
--     'requested_at', now(),
--     'proportional_prize_cents', v_prop_prize_cents
--   );
-- end;
-- $function$;
-- CREATE OR REPLACE FUNCTION public.request_payout_confirmation_reminder(p_ticket_id uuid)
--  RETURNS boolean
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_user_id uuid;
--   v_ticket record;
--   v_is_owner boolean;
--   v_participant_record record;
--   v_pending_count int := 0;
-- begin
--   v_user_id := auth.uid();
--   if v_user_id is null then
--     raise exception 'No autenticado';
--   end if;
--
--   select * into v_ticket from public.tickets where id = p_ticket_id;
--   if not found then
--     raise exception 'Décimo no encontrado';
--   end if;
--
--   if v_ticket.prize_amount_cents <= 0 then
--     raise exception 'El décimo no tiene premio a liquidar';
--   end if;
--
--   v_is_owner := (v_ticket.owner_id = v_user_id);
--
--   if v_is_owner then
--     -- Recordatorio del propietario a los participantes pendientes
--     for v_participant_record in
--       select s.*, p.display_name
--       from public.ownership_shares s
--       left join public.profiles p on p.id = s.user_id
--       where s.ticket_id = p_ticket_id
--         and s.role = 'PARTICIPANTE'
--         and s.status = 'ACEPTADA'
--         and s.percentage > 0
--         and s.prize_paid_confirmed = false
--     loop
--       v_pending_count := v_pending_count + 1;
--
--       -- Notificación al participante
--       insert into public.notifications (
--         user_id, ticket_id, type, title, body, action_url, metadata
--       ) values (
--         v_participant_record.user_id,
--         p_ticket_id,
--         'PAYOUT_REMINDER',
--         'Recordatorio de cobro de premio',
--         'El custodio del décimo Nº ' || v_ticket.number || ' te solicita confirmar si has recibido tu parte del premio (' ||
--           to_char((v_ticket.prize_amount_cents / 100.0) * (v_participant_record.percentage / 100.0), 'FM999G999G999D00') || ' €).',
--         '/billete/' || p_ticket_id,
--         jsonb_build_object('share_id', v_participant_record.id)
--       );
--     end loop;
--
--     -- Auditoría
--     insert into public.audit_events (
--       ticket_id, actor_id, action, metadata
--     ) values (
--       p_ticket_id,
--       v_user_id,
--       'SOLICITUD_VALIDAR_COBRO',
--       jsonb_build_object('recipient_role', 'PARTICIPANTES', 'pending_count', v_pending_count)
--     );
--   else
--     -- Un participante notifica al propietario sobre el premio
--     insert into public.notifications (
--       user_id, ticket_id, type, title, body, action_url, metadata
--     ) values (
--       v_ticket.owner_id,
--       p_ticket_id,
--       'PAYOUT_REMINDER',
--       'Solicitud de cobro de premio',
--       'Un cotitular del décimo Nº ' || v_ticket.number || ' ha consultado el estado de liquidación del premio.',
--       '/billete/' || p_ticket_id,
--       jsonb_build_object('requested_by', v_user_id)
--     );
--
--     -- Auditoría
--     insert into public.audit_events (
--       ticket_id, actor_id, target_user_id, action, metadata
--     ) values (
--       p_ticket_id,
--       v_user_id,
--       v_ticket.owner_id,
--       'SOLICITUD_VALIDAR_COBRO',
--       jsonb_build_object('recipient_role', 'PROPIETARIO')
--     );
--   end if;
--
--   return true;
-- end;
-- $function$;
