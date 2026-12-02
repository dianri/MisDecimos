-- =============================================================================
-- Migración: 20261202150000_guard_legal_records_and_revoke_anon.sql
-- Propósito (seguridad):
--   1. Registros legales (anexo del certificado): la app sigue insertando
--      directamente en ticket_legal_events y ticket_handwritten_signatures, pero
--      unas guardas BEFORE INSERT validan cada fila contra la base de datos:
--        - Eventos de custodia: solo el depositario, sin participación asociada,
--          100 % y precio del décimo.
--        - Eventos de participación (aceptada, firmada): solo con una participación
--          ACEPTADA propia; porcentaje e importe se toman de la base de datos.
--        - Renuncias: solo sobre una participación propia del décimo.
--        - created_at / signed_at los fija el servidor (no se pueden antedatar).
--      Firmas manuscritas de partícipe: solo con participación ACEPTADA propia.
--   2. Inmutabilidad: se eliminan las políticas DELETE de ticket_certifications
--      (además comparaba os.ticket_id = os.ticket_id) y de
--      ticket_handwritten_signatures. La app no borra estos registros.
--   3. Se retira EXECUTE a anon/PUBLIC en las RPC (todas exigen sesión) y en las
--      funciones de trigger y auxiliares, que no deben llamarse desde la API.
--   Las guardas retornan de inmediato cuando escribe un rol distinto de los de la
--   API (RPC SECURITY DEFINER, triggers, service_role): AGENTS.md §4.5.
-- =============================================================================

-- 1a. Guarda de eventos legales -----------------------------------------------
create or replace function public.guard_client_legal_event_insert()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_price numeric;
  v_share record;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  select owner_id, coalesce(ticket_price, 20) into v_owner, v_price
  from public.tickets where id = NEW.ticket_id;
  if not found then
    raise exception 'Décimo no encontrado' using errcode = '42501';
  end if;

  NEW.actor_user_id := v_uid;
  NEW.created_at := now();

  if NEW.event_type in ('CUSTODY_CERTIFIED', 'HANDWRITTEN_CUSTODY_SIGNED') then
    if v_owner is distinct from v_uid then
      raise exception 'Solo el depositario puede registrar la certificación de custodia'
        using errcode = '42501';
    end if;
    NEW.participation_id := null;
    NEW.share_percentage := 100;
    NEW.share_amount := v_price;
    return NEW;
  end if;

  if NEW.event_type in ('PARTICIPATION_ACCEPTED', 'PARTICIPATION_SIGNED', 'HANDWRITTEN_PARTICIPATION_SIGNED') then
    select id, percentage into v_share
    from public.ownership_shares
    where ticket_id = NEW.ticket_id
      and user_id = v_uid
      and status = 'ACEPTADA'
      and (NEW.participation_id is null or id = NEW.participation_id)
    order by updated_at desc nulls last
    limit 1;
    if not found then
      raise exception 'Solo puedes registrar eventos de una participación aceptada propia'
        using errcode = '42501';
    end if;
    NEW.participation_id := v_share.id;
    NEW.share_percentage := v_share.percentage;
    NEW.share_amount := round(v_price * v_share.percentage / 100, 2);
    return NEW;
  end if;

  if NEW.event_type in ('PARTICIPATION_RENOUNCED', 'HANDWRITTEN_PARTICIPATION_RENOUNCED') then
    -- La renuncia puede registrarse antes o después de la RPC (con la participación
    -- ya a 0 %), así que se conserva el porcentaje enviado, limitado a 0–100.
    select id into v_share
    from public.ownership_shares
    where ticket_id = NEW.ticket_id
      and user_id = v_uid
      and (NEW.participation_id is null or id = NEW.participation_id)
    order by updated_at desc nulls last
    limit 1;
    if not found then
      raise exception 'Solo puedes registrar la renuncia de una participación propia'
        using errcode = '42501';
    end if;
    NEW.participation_id := v_share.id;
    NEW.share_percentage := least(greatest(coalesce(NEW.share_percentage, 0), 0), 100);
    NEW.share_amount := round(v_price * NEW.share_percentage / 100, 2);
    return NEW;
  end if;

  raise exception 'Tipo de evento legal no permitido desde la app' using errcode = '42501';
end;
$function$;

-- 1b. Guarda de firmas manuscritas --------------------------------------------
create or replace function public.guard_client_handwritten_signature_insert()
returns trigger
language plpgsql
set search_path = public, auth
as $function$
declare
  v_uid uuid := auth.uid();
  v_share_id uuid;
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  NEW.signer_user_id := v_uid;
  NEW.signed_at := now();

  if NEW.signer_role = 'participant' then
    select id into v_share_id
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
    NEW.participation_id := v_share_id;
  else
    NEW.participation_id := null;
  end if;

  return NEW;
end;
$function$;

revoke all on function public.guard_client_legal_event_insert() from public, anon, authenticated;
revoke all on function public.guard_client_handwritten_signature_insert() from public, anon, authenticated;

drop trigger if exists trg_guard_client_legal_event_insert on public.ticket_legal_events;
create trigger trg_guard_client_legal_event_insert
  before insert on public.ticket_legal_events
  for each row execute function public.guard_client_legal_event_insert();

drop trigger if exists trg_guard_client_handwritten_signature_insert on public.ticket_handwritten_signatures;
create trigger trg_guard_client_handwritten_signature_insert
  before insert on public.ticket_handwritten_signatures
  for each row execute function public.guard_client_handwritten_signature_insert();

-- 2. Inmutabilidad de certificaciones y firmas --------------------------------
drop policy if exists "ticket_certifications_delete" on public.ticket_certifications;
drop policy if exists "ticket_handwritten_signatures_delete" on public.ticket_handwritten_signatures;

-- 3. Permisos de ejecución ------------------------------------------------------
do $$
declare
  v_fn text;
  v_rpc text[] := array[
    'accept_pending_invite(text, boolean)',
    'cancel_all_pending_invites(uuid)',
    'cancel_pending_invite(uuid)',
    'confirm_prize_payout_received(uuid)',
    'confirm_prize_received(uuid)',
    'create_equal_split_participations(uuid, integer, boolean)',
    'create_manual_participation(uuid, numeric, text)',
    'create_ticket(character varying, character varying, character varying, text, text, date, numeric, text, uuid, text)',
    'is_ticket_owner(uuid)',
    'mark_all_notifications_read()',
    'reject_pending_invite(text)',
    'renounce_own_participation(uuid)',
    'request_payout_confirmation_reminder(uuid)',
    'request_prize_payout_confirmation(uuid)',
    'request_share_waiver(uuid)',
    'reset_ticket_prize_simulation(uuid)',
    'respond_share_waiver(uuid, boolean)',
    'toggle_archive_ticket(uuid, boolean)',
    'user_can_access_ticket(uuid)'
  ];
  v_internal text[] := array[
    '_audit_actor_name(uuid)',
    'audit_handwritten_signature_fn()',
    'audit_ownership_share_fn()',
    'audit_ticket_certification_fn()',
    'audit_ticket_delete_fn()',
    'audit_ticket_insert_fn()',
    'audit_ticket_update_fn()',
    'cleanup_expired_autofirma_sessions()',
    'enforce_certified_ticket_lock()',
    'guard_handwritten_signed_ticket()',
    'guard_signed_participation_renounce()',
    'handle_new_user()',
    'prevent_ticket_legal_events_mutation()',
    'set_ticket_user_notes_updated_at()',
    'trigger_send_push_notification()'
  ];
begin
  foreach v_fn in array v_rpc loop
    execute format('revoke execute on function public.%s from public, anon', v_fn);
    execute format('grant execute on function public.%s to authenticated, service_role', v_fn);
  end loop;
  -- Funciones de trigger y auxiliares: los triggers no necesitan EXECUTE del rol que escribe
  foreach v_fn in array v_internal loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', v_fn);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- =============================================================================
-- ROLLBACK:
-- DROP TRIGGER IF EXISTS trg_guard_client_legal_event_insert ON public.ticket_legal_events;
-- DROP TRIGGER IF EXISTS trg_guard_client_handwritten_signature_insert ON public.ticket_handwritten_signatures;
-- DROP FUNCTION IF EXISTS public.guard_client_legal_event_insert();
-- DROP FUNCTION IF EXISTS public.guard_client_handwritten_signature_insert();
-- CREATE POLICY "ticket_certifications_delete" ON public.ticket_certifications
--   FOR DELETE TO authenticated USING ((custodian_user_id = auth.uid()) AND (NOT (EXISTS (
--     SELECT 1 FROM ownership_shares os
--     WHERE ((os.ticket_id = os.ticket_id) AND (os.role = 'PARTICIPANTE'::text) AND (os.status = 'ACEPTADA'::text))))));
-- CREATE POLICY "ticket_handwritten_signatures_delete" ON public.ticket_handwritten_signatures
--   FOR DELETE TO authenticated USING ((signer_user_id = auth.uid()));
-- Permisos: para cada función de las listas v_rpc y v_internal de arriba:
--   GRANT EXECUTE ON FUNCTION public.<función> TO PUBLIC, anon, authenticated;
-- NOTIFY pgrst, 'reload schema';
-- No se borran datos.
-- =============================================================================
