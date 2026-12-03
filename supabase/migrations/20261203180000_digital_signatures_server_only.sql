-- v1.18.2 · Las firmas con certificado digital solo se registran desde el servidor.
--
-- La Edge Function verify-signature verifica la firma CMS, la cadena del certificado hasta una
-- autoridad admitida y el contenido firmado, y guarda la certificación o el evento legal con
-- service_role. Desde la app (roles authenticated/anon) ya no se puede:
--   · insertar en ticket_certifications (se elimina su política INSERT y el trigger lo rechaza);
--   · insertar eventos legales con firma o datos de certificado (signature_b64, cert_issuer,
--     cert_serial, cert_method distinto de 'handwritten') ni de los tipos CUSTODY_CERTIFIED y
--     PARTICIPATION_SIGNED.
-- Siguen permitidos desde la app: PARTICIPATION_ACCEPTED, la renuncia sin certificado y las
-- firmas manuscritas (HANDWRITTEN_*), como hasta ahora.
-- Los triggers siguen el patrón guard_client_*: retornan de inmediato si quien escribe no es un
-- rol de la API, así que no afectan a la Edge Function (service_role) ni a las RPC.

DROP POLICY IF EXISTS ticket_certifications_insert ON public.ticket_certifications;

CREATE OR REPLACE FUNCTION public.guard_client_certification_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'auth'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  raise exception 'La certificación con certificado digital se registra en el servidor tras verificar la firma'
    using errcode = '42501';
end;
$function$;

CREATE OR REPLACE FUNCTION public.guard_client_legal_event_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;
  if NEW.event_type in ('CUSTODY_CERTIFIED', 'PARTICIPATION_SIGNED')
     or NEW.signature_b64 is not null
     or NEW.cert_issuer is not null
     or NEW.cert_serial is not null
     or coalesce(NEW.cert_method, 'handwritten') <> 'handwritten' then
    raise exception 'Las firmas con certificado digital se registran en el servidor tras verificarlas'
      using errcode = '42501';
  end if;
  if char_length(coalesce(NEW.actor_name, '')) > 120
     or coalesce(NEW.actor_name, '') ~ '[[:cntrl:]<>]'
     or char_length(coalesce(NEW.actor_nif, '')) > 20
     or char_length(coalesce(NEW.payload_sha256, '')) > 128
     or pg_column_size(NEW.metadata) > 8192 then
    raise exception 'Datos del evento legal no válidos o demasiado largos' using errcode = '22023';
  end if;
  return NEW;
end;
$function$;

-- ROLLBACK: (no borra datos; vuelve a permitir que la app inserte firmas digitales sin verificar)
-- CREATE POLICY ticket_certifications_insert ON public.ticket_certifications AS PERMISSIVE FOR INSERT TO authenticated
--   WITH CHECK (((custodian_user_id = auth.uid()) AND (EXISTS ( SELECT 1
--    FROM tickets t
--   WHERE ((t.id = ticket_certifications.ticket_id) AND (t.owner_id = auth.uid()))))));
-- CREATE OR REPLACE FUNCTION public.guard_client_certification_limits()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'auth'
-- AS $function$
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--   NEW.custodian_user_id := auth.uid();
--   NEW.signed_at := now();
--   if char_length(btrim(coalesce(NEW.custodian_name, ''))) not between 1 and 120
--      or NEW.custodian_name ~ '[[:cntrl:]<>]'
--      or NEW.custodian_nif !~ '^[A-Za-z0-9 -]{1,20}$'
--      or char_length(coalesce(NEW.cert_issuer, '')) > 300
--      or char_length(coalesce(NEW.cert_serial, '')) > 100
--      or char_length(coalesce(NEW.signature_b64, '')) > 200000
--      or char_length(coalesce(NEW.payload_sha256, '')) > 128
--      or char_length(coalesce(NEW.photo_path, '')) > 300
--      or char_length(coalesce(NEW.photo_sha256, '')) > 128
--      or char_length(coalesce(NEW.verification_code, '')) > 40 then
--     raise exception 'Datos de la certificación no válidos o demasiado largos' using errcode = '22023';
--   end if;
--   return NEW;
-- end;
-- $function$;
-- CREATE OR REPLACE FUNCTION public.guard_client_legal_event_limits()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SET search_path TO 'public'
-- AS $function$
-- begin
--   if current_user not in ('authenticated', 'anon') then
--     return NEW;
--   end if;
--   if char_length(coalesce(NEW.actor_name, '')) > 120
--      or coalesce(NEW.actor_name, '') ~ '[[:cntrl:]<>]'
--      or char_length(coalesce(NEW.actor_nif, '')) > 20
--      or char_length(coalesce(NEW.cert_issuer, '')) > 300
--      or char_length(coalesce(NEW.cert_serial, '')) > 100
--      or char_length(coalesce(NEW.signature_b64, '')) > 200000
--      or char_length(coalesce(NEW.payload_sha256, '')) > 128
--      or pg_column_size(NEW.metadata) > 8192 then
--     raise exception 'Datos del evento legal no válidos o demasiado largos' using errcode = '22023';
--   end if;
--   return NEW;
-- end;
-- $function$;
-- (Tras revertir, volver a desplegar la versión anterior de la app: la 1.18.2 envía las firmas
--  digitales a la Edge Function verify-signature, que puede seguir desplegada sin problema.)
