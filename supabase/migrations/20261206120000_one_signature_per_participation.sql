-- v1.36.0 · Una sola firma manuscrita por participación.
--
-- Desde la v1.35.0 un partícipe podía volver a firmar a mano si su porcentaje había aumentado.
-- Ya no hace falta: un aumento por reparto es una mejora, la firma existente sigue siendo válida y
-- el cambio queda en el anexo cronológico del documento. El servidor vuelve a rechazar una segunda
-- firma manuscrita de la misma participación. Las firmas ya guardadas no se tocan.

CREATE OR REPLACE FUNCTION public.guard_client_handwritten_signature_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_share record;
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

    if exists (
      select 1 from public.ticket_handwritten_signatures
      where participation_id = v_share.id and signer_role = 'participant'
    ) then
      raise exception 'Ya has firmado esta participación' using errcode = '42501';
    end if;
  else
    NEW.participation_id := null;
  end if;

  return NEW;
end;
$function$;

-- ROLLBACK:
-- (No borra datos: vuelve a permitir una nueva firma manuscrita si el porcentaje aumentó, como en v1.35.0.)
-- CREATE OR REPLACE FUNCTION public.guard_client_handwritten_signature_insert()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- declare
--   v_uid uuid := auth.uid();
--   v_share record;
--   v_last_signed_pct numeric;
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--
--   NEW.signer_user_id := v_uid;
--   NEW.signed_at := now();
--
--   if NEW.signer_role = 'participant' then
--     select id, percentage into v_share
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
--     NEW.participation_id := v_share.id;
--
--     if exists (
--       select 1 from public.ticket_handwritten_signatures
--       where participation_id = v_share.id and signer_role = 'participant'
--     ) then
--       select ev.share_percentage into v_last_signed_pct
--       from public.ticket_legal_events ev
--       where ev.participation_id = v_share.id
--         and ev.event_type in ('PARTICIPATION_SIGNED', 'HANDWRITTEN_PARTICIPATION_SIGNED')
--       order by ev.created_at desc
--       limit 1;
--
--       if v_last_signed_pct is null or v_share.percentage <= v_last_signed_pct then
--         raise exception 'Ya has firmado esta participación' using errcode = '42501';
--       end if;
--     end if;
--   else
--     NEW.participation_id := null;
--   end if;
--
--   return NEW;
-- end;
-- $function$;
