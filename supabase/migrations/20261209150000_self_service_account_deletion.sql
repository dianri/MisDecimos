-- v1.40.0: eliminación de cuenta automática desde la app, protegiendo a las demás partes.
--
-- · request_account_deletion(): la pide el propio usuario.
--     - Sin décimos compartidos «vivos» → se elimina al momento.
--     - Con décimos compartidos vivos (sorteo aún sin celebrar/comprobar o premio sin liquidar) → se
--       aplaza (RGPD art. 17.3.e: defensa de reclamaciones de las demás partes), se avisa a cada parte
--       y se completa sola cuando dejan de estar vivos (proceso diario con pg_cron).
-- · Al eliminar:
--     - Se borran los décimos no compartidos, notas, avisos, suscripciones push, mensajes de ayuda,
--       invitaciones pendientes y la foto; se bloquea el acceso (Auth) y se cierran las sesiones.
--     - En los décimos compartidos se conserva TODO lo que protege a las demás partes: participación,
--       auditoría, cobros, firmas, certificados y el NOMBRE con el que figuraba (los partícipes siguen
--       viendo a quién reclamar). Se avisa a cada parte para que descargue el PDF del acuerdo.
--     - Correo y teléfono se guardan bloqueados en account_deletion_archive (solo administrador, para
--       un requerimiento legal) durante 5 años desde el último sorteo conservado; después se purgan
--       también las firmas, certificados y eventos legales de esa persona y su nombre pasa a
--       «Usuario eliminado».

alter table public.profiles
  add column if not exists deletion_requested_at timestamptz,
  add column if not exists deleted_at timestamptz;

create table if not exists public.account_deletion_archive (
  user_id uuid primary key,
  email text,
  phone text,
  display_name text,
  requested_at timestamptz,
  deleted_at timestamptz not null default now(),
  purge_after timestamptz not null,
  purged_at timestamptz,
  kept_ticket_ids uuid[] not null default '{}'
);
alter table public.account_deletion_archive enable row level security;
revoke all on public.account_deletion_archive from public, anon, authenticated;

-- Décimos compartidos que todavía impiden eliminar la cuenta.
create or replace function public._account_deletion_blocking_tickets(p_user_id uuid)
 RETURNS TABLE(ticket_id uuid, number text, draw_name text, draw_date date, reason text)
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.number::text, t.draw_name, t.draw_date,
         case when coalesce(t.prize_amount_cents, 0) > 0 then 'PREMIO_PENDIENTE' else 'SORTEO_PENDIENTE' end
  from public.tickets t
  where (t.owner_id = p_user_id
         or exists (select 1 from public.ownership_shares s
                    where s.ticket_id = t.id and s.user_id = p_user_id and s.status = 'ACEPTADA'))
    and exists (select 1 from public.ownership_shares o
                where o.ticket_id = t.id and o.user_id <> p_user_id and o.status = 'ACEPTADA')
    and upper(coalesce(t.status, '')) <> 'LIQUIDADO'
    and t.draw_date > (current_date - interval '5 years')
    and (coalesce(t.prize_amount_cents, 0) > 0
         or (t.last_checked_at is null and t.draw_date > (current_date - interval '3 months')));
$function$;

-- Ejecuta la eliminación (sin comprobar bloqueos: lo hacen quienes la llaman).
create or replace function public._execute_account_deletion(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_profile record;
  v_name text;
  v_email text;
  v_kept uuid[];
  v_deleted uuid[];
  v_last_draw date;
begin
  select id, display_name, phone, deletion_requested_at, deleted_at into v_profile
  from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'La cuenta no existe.';
  end if;
  if v_profile.deleted_at is not null then
    raise exception 'Esta cuenta ya está eliminada.';
  end if;
  v_name := coalesce(nullif(btrim(v_profile.display_name), ''), 'Una persona del reparto');
  select email into v_email from auth.users where id = p_user_id;

  -- Décimos que se conservan: los propios con otras personas en el reparto (en cualquier estado)
  -- y los de otros propietarios en los que participa.
  select coalesce(array_agg(distinct t.id), '{}') into v_kept
  from public.tickets t
  where (t.owner_id = p_user_id
         and exists (select 1 from public.ownership_shares o where o.ticket_id = t.id and o.user_id <> p_user_id))
     or (t.owner_id <> p_user_id
         and exists (select 1 from public.ownership_shares s where s.ticket_id = t.id and s.user_id = p_user_id));

  select coalesce(array_agg(t.id), '{}') into v_deleted
  from public.tickets t
  where t.owner_id = p_user_id and not (t.id = any(v_kept));

  select max(t.draw_date) into v_last_draw from public.tickets t where t.id = any(v_kept);

  -- Aviso a cada parte de los décimos conservados.
  insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
  select distinct on (o.user_id, t.id)
    o.user_id, t.id, 'ACCOUNT_DELETED',
    'Una persona del reparto ha eliminado su cuenta',
    v_name || ' ha eliminado su cuenta de Mis Décimos. El reparto y el acuerdo del décimo ' || t.number ||
      ' (' || coalesce(t.draw_name, '') || ') siguen vigentes y se conservan. Te recomendamos descargar el PDF del acuerdo.',
    '/billetes/' || t.id || '?tab=certification',
    jsonb_build_object('ticket_id', t.id, 'tab', 'certification')
  from public.tickets t
  join public.ownership_shares o on o.ticket_id = t.id
  where t.id = any(v_kept) and o.user_id <> p_user_id and o.status = 'ACEPTADA';

  insert into public.account_deletion_archive
    (user_id, email, phone, display_name, requested_at, deleted_at, purge_after, kept_ticket_ids)
  values
    (p_user_id, v_email, v_profile.phone, v_profile.display_name, v_profile.deletion_requested_at, now(),
     greatest(now(), coalesce(v_last_draw::timestamptz, now())) + interval '5 years', v_kept);

  delete from public.tickets where id = any(v_deleted);

  -- Invitaciones sin reclamar de sus décimos conservados: se anulan y su % vuelve al propietario.
  with cancelled as (
    update public.pending_invites pi
       set status = 'CANCELADA', updated_at = now()
     where pi.status = 'PENDIENTE'
       and pi.ticket_id in (select t.id from public.tickets t where t.owner_id = p_user_id)
    returning pi.ticket_id, pi.percentage
  ), sums as (
    select c.ticket_id, sum(c.percentage) as pct from cancelled c group by c.ticket_id
  )
  update public.ownership_shares os
     set percentage = os.percentage + sums.pct, updated_at = now()
    from sums
   where os.ticket_id = sums.ticket_id and os.user_id = p_user_id and os.role = 'PROPIETARIO';

  delete from public.notifications where user_id = p_user_id;
  delete from public.web_push_subscriptions where user_id = p_user_id;
  delete from public.ticket_user_notes where user_id = p_user_id;
  delete from public.ticket_archive_hides where user_id = p_user_id;
  delete from public.support_messages where user_id = p_user_id;

  update public.profiles
     set email = null, phone = null, avatar_url = null, push_enabled = false,
         deleted_at = now(), deletion_requested_at = null, updated_at = now()
   where id = p_user_id;

  -- Bloqueo del acceso: correo ficticio, sin Google ni contraseña, sesiones cerradas.
  update auth.users
     set email = 'eliminada-' || p_user_id::text || '@cuenta-eliminada.invalid',
         phone = null,
         encrypted_password = '',
         raw_user_meta_data = jsonb_build_object('account_deleted', true),
         banned_until = 'infinity',
         updated_at = now()
   where id = p_user_id;
  delete from auth.mfa_factors where user_id = p_user_id;
  delete from auth.identities where user_id = p_user_id;
  delete from auth.refresh_tokens where user_id = p_user_id::text;
  delete from auth.sessions where user_id = p_user_id;

  insert into public.audit_events (ticket_id, actor_id, action, metadata)
  values (null, p_user_id, 'ACCOUNT_DELETED',
          jsonb_build_object('actor_name', v_name, 'kept_tickets', cardinality(v_kept),
                             'deleted_tickets', cardinality(v_deleted)));

  return jsonb_build_object('status', 'deleted',
                            'deleted_ticket_ids', to_jsonb(v_deleted),
                            'kept_tickets', cardinality(v_kept));
end;
$function$;

create or replace function public._account_deletion_blocking_json(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('ticket_id', b.ticket_id, 'number', b.number,
                                               'draw_name', b.draw_name, 'draw_date', b.draw_date,
                                               'reason', b.reason) order by b.draw_date), '[]'::jsonb)
  from public._account_deletion_blocking_tickets(p_user_id) b;
$function$;

-- El usuario pide eliminar su cuenta.
create or replace function public.request_account_deletion()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_name text;
  v_requested timestamptz;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;
  select display_name, deletion_requested_at, deleted_at into v_profile
  from public.profiles where id = v_uid for update;
  if not found or v_profile.deleted_at is not null then
    raise exception 'Esta cuenta ya está eliminada.';
  end if;

  if not exists (select 1 from public._account_deletion_blocking_tickets(v_uid)) then
    return public._execute_account_deletion(v_uid);
  end if;

  v_requested := coalesce(v_profile.deletion_requested_at, now());
  if v_profile.deletion_requested_at is null then
    update public.profiles set deletion_requested_at = v_requested, updated_at = now() where id = v_uid;
    v_name := coalesce(nullif(btrim(v_profile.display_name), ''), 'Una persona del reparto');

    insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
    select distinct on (o.user_id, b.ticket_id)
      o.user_id, b.ticket_id, 'ACCOUNT_DELETION_REQUESTED',
      'Solicitud de eliminación de cuenta',
      v_name || ' ha solicitado eliminar su cuenta. Tu participación y el acuerdo del décimo ' || b.number ||
        ' (' || coalesce(b.draw_name, '') || ') siguen vigentes: la cuenta no se eliminará hasta que el sorteo se celebre y, si hay premio, se reparta. Te recomendamos descargar ya el PDF del acuerdo.',
      '/billetes/' || b.ticket_id || '?tab=certification',
      jsonb_build_object('ticket_id', b.ticket_id, 'tab', 'certification')
    from public._account_deletion_blocking_tickets(v_uid) b
    join public.ownership_shares o on o.ticket_id = b.ticket_id
    where o.user_id <> v_uid and o.status = 'ACEPTADA';
  end if;

  return jsonb_build_object('status', 'scheduled', 'requested_at', v_requested,
                            'blocking_tickets', public._account_deletion_blocking_json(v_uid));
end;
$function$;

-- Estado de la solicitud del propio usuario.
create or replace function public.get_account_deletion_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_requested timestamptz;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;
  select deletion_requested_at into v_requested from public.profiles where id = v_uid;
  return jsonb_build_object('requested_at', v_requested,
                            'blocking_tickets', public._account_deletion_blocking_json(v_uid));
end;
$function$;

-- El usuario cancela una solicitud aplazada.
create or replace function public.cancel_account_deletion()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_profile record;
  v_name text;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión.' using errcode = '42501';
  end if;
  select display_name, deletion_requested_at into v_profile from public.profiles where id = v_uid for update;
  if not found or v_profile.deletion_requested_at is null then
    return false;
  end if;
  update public.profiles set deletion_requested_at = null, updated_at = now() where id = v_uid;
  v_name := coalesce(nullif(btrim(v_profile.display_name), ''), 'Una persona del reparto');

  insert into public.notifications (user_id, ticket_id, type, title, body, action_url, metadata)
  select distinct on (o.user_id, b.ticket_id)
    o.user_id, b.ticket_id, 'ACCOUNT_DELETION_CANCELLED',
    'Eliminación de cuenta cancelada',
    v_name || ' ha cancelado la eliminación de su cuenta. El décimo ' || b.number ||
      ' (' || coalesce(b.draw_name, '') || ') sigue igual.',
    '/billetes/' || b.ticket_id,
    jsonb_build_object('ticket_id', b.ticket_id)
  from public._account_deletion_blocking_tickets(v_uid) b
  join public.ownership_shares o on o.ticket_id = b.ticket_id
  where o.user_id <> v_uid and o.status = 'ACEPTADA';
  return true;
end;
$function$;

-- Permite a la purga (y solo a ella) borrar eventos legales de cuentas eliminadas hace 5 años.
CREATE OR REPLACE FUNCTION public.prevent_ticket_legal_events_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if tg_op = 'UPDATE' then
    raise exception 'ticket_legal_events es inmutable: UPDATE no permitido';
  end if;

  -- Permitir únicamente el borrado en cascada cuando el décimo padre está siendo eliminado
  -- o la purga de datos de una cuenta eliminada (v1.40.0, process_account_deletions).
  if tg_op = 'DELETE' then
    if coalesce(current_setting('app.account_purge', true), '') = 'on' then
      return old;
    end if;
    if pg_trigger_depth() = 0 or exists (
      select 1 from public.tickets t where t.id = old.ticket_id
    ) then
      raise exception 'ticket_legal_events es inmutable: DELETE no permitido';
    end if;
    return old;
  end if;

  return null;
end;
$function$;

-- Proceso diario: completa las eliminaciones aplazadas y purga los datos conservados vencidos.
create or replace function public.process_account_deletions()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  r record;
  v_done int := 0;
  v_purged int := 0;
  v_errors int := 0;
begin
  for r in
    select p.id from public.profiles p
    where p.deletion_requested_at is not null and p.deleted_at is null
  loop
    begin
      if not exists (select 1 from public._account_deletion_blocking_tickets(r.id)) then
        perform public._execute_account_deletion(r.id);
        v_done := v_done + 1;
      end if;
    exception when others then
      v_errors := v_errors + 1;
      raise warning 'process_account_deletions: % -> %', r.id, sqlerrm;
    end;
  end loop;

  for r in
    select a.user_id from public.account_deletion_archive a
    where a.purged_at is null and a.purge_after <= now()
  loop
    begin
      perform set_config('app.account_purge', 'on', true);
      delete from public.ticket_legal_events where actor_user_id = r.user_id;
      delete from public.ticket_handwritten_signatures where signer_user_id = r.user_id;
      delete from public.ticket_certifications where custodian_user_id = r.user_id;
      perform set_config('app.account_purge', 'off', true);
      update public.profiles set display_name = 'Usuario eliminado', updated_at = now() where id = r.user_id;
      update public.account_deletion_archive
         set email = null, phone = null, display_name = null, purged_at = now()
       where user_id = r.user_id;
      v_purged := v_purged + 1;
    exception when others then
      perform set_config('app.account_purge', 'off', true);
      v_errors := v_errors + 1;
      raise warning 'process_account_deletions purge: % -> %', r.user_id, sqlerrm;
    end;
  end loop;

  return jsonb_build_object('deleted', v_done, 'purged', v_purged, 'errors', v_errors);
end;
$function$;

revoke execute on function public._account_deletion_blocking_tickets(uuid) from public, anon, authenticated;
revoke execute on function public._account_deletion_blocking_json(uuid) from public, anon, authenticated;
revoke execute on function public._execute_account_deletion(uuid) from public, anon, authenticated;
revoke execute on function public.process_account_deletions() from public, anon, authenticated;
revoke execute on function public.request_account_deletion() from public, anon;
revoke execute on function public.get_account_deletion_status() from public, anon;
revoke execute on function public.cancel_account_deletion() from public, anon;
grant execute on function public.request_account_deletion() to authenticated;
grant execute on function public.get_account_deletion_status() to authenticated;
grant execute on function public.cancel_account_deletion() to authenticated;

create extension if not exists pg_cron;
select cron.schedule('process-account-deletions', '23 3 * * *', 'select public.process_account_deletions()');

-- ROLLBACK:
-- select cron.unschedule('process-account-deletions');
-- drop function if exists public.process_account_deletions();
-- drop function if exists public.cancel_account_deletion();
-- drop function if exists public.get_account_deletion_status();
-- drop function if exists public.request_account_deletion();
-- drop function if exists public._account_deletion_blocking_json(uuid);
-- drop function if exists public._execute_account_deletion(uuid);
-- drop function if exists public._account_deletion_blocking_tickets(uuid);
-- CREATE OR REPLACE FUNCTION public.prevent_ticket_legal_events_mutation()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public'
-- AS $function$
-- begin
--   if tg_op = 'UPDATE' then
--     raise exception 'ticket_legal_events es inmutable: UPDATE no permitido';
--   end if;
--
--   -- Permitir únicamente el borrado en cascada cuando el décimo padre está siendo eliminado
--   if tg_op = 'DELETE' then
--     if pg_trigger_depth() = 0 or exists (
--       select 1 from public.tickets t where t.id = old.ticket_id
--     ) then
--       raise exception 'ticket_legal_events es inmutable: DELETE no permitido';
--     end if;
--     return old;
--   end if;
--
--   return null;
-- end;
-- $function$;
-- ATENCIÓN: lo siguiente borra datos creados por la funcionalidad (archivo de cuentas eliminadas y
-- marcas de solicitud/eliminación). Las cuentas ya eliminadas siguen bloqueadas en Auth.
-- drop table if exists public.account_deletion_archive;
-- alter table public.profiles drop column if exists deletion_requested_at, drop column if exists deleted_at;
-- (pg_cron puede quedarse instalada; si no se usa para nada más: drop extension if exists pg_cron;)
