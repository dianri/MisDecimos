-- =============================================================================
-- Migración: 20261130014500_fix_audit_logs_lifecycle_and_rls.sql
-- Propósito:
--   1. Garantizar inmutabilidad de public.audit_events al borrar un décimo
--      (ticket_id nullable + ON DELETE SET NULL en lugar de ON DELETE CASCADE).
--   2. Añadir triggers completos con snapshot descriptivo en metadata (jsonb)
--      sobre tickets, ownership_shares, ticket_certifications y
--      ticket_handwritten_signatures.
--   3. Ampliar la política RLS SELECT de public.audit_events para incluir
--      actor_id = auth.uid() y target_user_id = auth.uid() además de
--      user_can_access_ticket(ticket_id).
-- =============================================================================

-- 1. Inmutabilidad de audit_events tras borrado de tickets
ALTER TABLE public.audit_events
  ALTER COLUMN ticket_id DROP NOT NULL;

ALTER TABLE public.audit_events
  DROP CONSTRAINT IF EXISTS audit_events_ticket_id_fkey;

ALTER TABLE public.audit_events
  ADD CONSTRAINT audit_events_ticket_id_fkey
  FOREIGN KEY (ticket_id)
  REFERENCES public.tickets(id)
  ON DELETE SET NULL;

-- 2. Política RLS SELECT ampliada (actor, destinatario o acceso al décimo)
DROP POLICY IF EXISTS "audit_events_select" ON public.audit_events;

CREATE POLICY "audit_events_select" ON public.audit_events
  FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR target_user_id = auth.uid()
    OR (ticket_id IS NOT NULL AND public.user_can_access_ticket(ticket_id))
  );

-- 3. Helper interno para obtener nombre legible del actor/destinatario
CREATE OR REPLACE FUNCTION public._audit_actor_name(p_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(trim(display_name), ''),
    NULLIF(trim(email), ''),
    'Usuario'
  )
  FROM public.profiles
  WHERE id = p_user_id
  LIMIT 1;
$$;

-- 4. Trigger: Alta de décimo (deferred para no duplicar DECIMO_CREADO de RPCs)
CREATE OR REPLACE FUNCTION public.audit_ticket_insert_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor uuid;
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.audit_events
    WHERE ticket_id = NEW.id
      AND action IN ('DECIMO_CREADO', 'TICKET_CREATED')
  ) THEN
    RETURN NEW;
  END IF;

  v_actor := COALESCE(auth.uid(), NEW.owner_id);
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
  VALUES (
    NEW.id,
    v_actor,
    'TICKET_CREATED',
    jsonb_build_object(
      'ticket_number', NEW.number,
      'draw_name', NEW.draw_name,
      'draw_date', NEW.draw_date,
      'serie', NEW.serie,
      'fraction', NEW.fraccion,
      'amount', NEW.ticket_price,
      'actor_name', public._audit_actor_name(v_actor)
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ticket_insert ON public.tickets;
CREATE CONSTRAINT TRIGGER trg_audit_ticket_insert
  AFTER INSERT ON public.tickets
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_ticket_insert_fn();

-- 5. Trigger: Actualización relevante de décimo (premio o datos principales)
CREATE OR REPLACE FUNCTION public.audit_ticket_update_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor uuid;
  v_action text;
BEGIN
  IF (
    OLD.number IS NOT DISTINCT FROM NEW.number
    AND OLD.draw_name IS NOT DISTINCT FROM NEW.draw_name
    AND OLD.draw_date IS NOT DISTINCT FROM NEW.draw_date
    AND OLD.serie IS NOT DISTINCT FROM NEW.serie
    AND OLD.fraccion IS NOT DISTINCT FROM NEW.fraccion
    AND OLD.ticket_price IS NOT DISTINCT FROM NEW.ticket_price
    AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.prize_amount_cents IS NOT DISTINCT FROM NEW.prize_amount_cents
  ) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.audit_events
    WHERE ticket_id = NEW.id
      AND action IN (
        'PREMIO_COMPROBADO',
        'DECIMO_LIQUIDADO',
        'SIMULACION_PREMIO_RESTABLECIDA',
        'TICKET_UPDATED',
        'PRIZE_UPDATED'
      )
      AND created_at >= now() - interval '2 seconds'
  ) THEN
    RETURN NEW;
  END IF;

  v_actor := COALESCE(auth.uid(), NEW.owner_id);
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  v_action := CASE
    WHEN OLD.prize_amount_cents IS DISTINCT FROM NEW.prize_amount_cents THEN 'PRIZE_UPDATED'
    ELSE 'TICKET_UPDATED'
  END;

  INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
  VALUES (
    NEW.id,
    v_actor,
    v_action,
    jsonb_build_object(
      'ticket_number', NEW.number,
      'draw_name', NEW.draw_name,
      'draw_date', NEW.draw_date,
      'serie', NEW.serie,
      'fraction', NEW.fraccion,
      'amount', NEW.ticket_price,
      'prize_amount_cents', NEW.prize_amount_cents,
      'status', NEW.status,
      'actor_name', public._audit_actor_name(v_actor)
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ticket_update ON public.tickets;
CREATE CONSTRAINT TRIGGER trg_audit_ticket_update
  AFTER UPDATE ON public.tickets
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_ticket_update_fn();

-- 6. Trigger: Eliminación de décimo (BEFORE DELETE con snapshot completo)
CREATE OR REPLACE FUNCTION public.audit_ticket_delete_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor uuid;
BEGIN
  v_actor := COALESCE(auth.uid(), OLD.owner_id);
  IF v_actor IS NULL THEN
    RETURN OLD;
  END IF;

  INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
  VALUES (
    NULL,
    v_actor,
    'TICKET_DELETED',
    jsonb_build_object(
      'ticket_id_snapshot', OLD.id,
      'ticket_number', OLD.number,
      'draw_name', OLD.draw_name,
      'draw_date', OLD.draw_date,
      'serie', OLD.serie,
      'fraction', OLD.fraccion,
      'amount', OLD.ticket_price,
      'status', OLD.status,
      'actor_name', public._audit_actor_name(v_actor)
    )
  );

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ticket_delete ON public.tickets;
CREATE TRIGGER trg_audit_ticket_delete
  BEFORE DELETE ON public.tickets
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_ticket_delete_fn();

-- 7. Trigger: Ciclo de vida de participaciones (ownership_shares)
CREATE OR REPLACE FUNCTION public.audit_ownership_share_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_ticket public.tickets%ROWTYPE;
  v_actor uuid;
  v_action text;
BEGIN
  IF NEW.role <> 'PARTICIPANTE' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_ticket FROM public.tickets WHERE id = NEW.ticket_id;

  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1 FROM public.audit_events
      WHERE ticket_id = NEW.ticket_id
        AND action IN (
          'PARTICIPACION_CREADA',
          'PARTICIPACION_ACEPTADA',
          'REPARTO_IGUALITARIO',
          'INVITACION_ENVIADA',
          'SHARE_INVITED',
          'SHARE_CREATED',
          'SHARE_ACCEPTED'
        )
        AND created_at >= now() - interval '2 seconds'
    ) THEN
      RETURN NEW;
    END IF;

    v_actor := COALESCE(auth.uid(), NEW.user_id, v_ticket.owner_id);
    v_action := CASE WHEN NEW.status = 'ACEPTADA' THEN 'SHARE_ACCEPTED' ELSE 'SHARE_INVITED' END;

    INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
    VALUES (
      NEW.ticket_id,
      v_actor,
      NEW.user_id,
      v_action,
      NEW.percentage,
      jsonb_build_object(
        'ticket_number', v_ticket.number,
        'draw_name', v_ticket.draw_name,
        'draw_date', v_ticket.draw_date,
        'percentage', NEW.percentage,
        'actor_name', public._audit_actor_name(v_actor),
        'target_name', public._audit_actor_name(NEW.user_id)
      )
    );
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    IF NEW.status = 'ACEPTADA' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.audit_events
        WHERE ticket_id = NEW.ticket_id
          AND action IN ('PARTICIPACION_ACEPTADA', 'SHARE_ACCEPTED')
          AND created_at >= now() - interval '2 seconds'
      ) THEN
        v_actor := COALESCE(auth.uid(), NEW.user_id);
        INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
        VALUES (
          NEW.ticket_id,
          v_actor,
          v_ticket.owner_id,
          'SHARE_ACCEPTED',
          NEW.percentage,
          jsonb_build_object(
            'ticket_number', v_ticket.number,
            'draw_name', v_ticket.draw_name,
            'draw_date', v_ticket.draw_date,
            'percentage', NEW.percentage,
            'actor_name', public._audit_actor_name(v_actor),
            'target_name', public._audit_actor_name(v_ticket.owner_id)
          )
        );
      END IF;
    ELSIF NEW.status = 'RENUNCIADA' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.audit_events
        WHERE ticket_id = NEW.ticket_id
          AND action IN (
            'RENUNCIA_VOLUNTARIA_PARTICIPANTE',
            'SOLICITUD_RENUNCIA_ACEPTADA',
            'SHARE_RENOUNCED'
          )
          AND created_at >= now() - interval '2 seconds'
      ) THEN
        v_actor := COALESCE(auth.uid(), NEW.user_id);
        INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
        VALUES (
          NEW.ticket_id,
          v_actor,
          v_ticket.owner_id,
          'SHARE_RENOUNCED',
          NEW.percentage,
          jsonb_build_object(
            'ticket_number', v_ticket.number,
            'draw_name', v_ticket.draw_name,
            'draw_date', v_ticket.draw_date,
            'percentage', NEW.percentage,
            'actor_name', public._audit_actor_name(v_actor),
            'target_name', public._audit_actor_name(v_ticket.owner_id)
          )
        );
      END IF;
    ELSIF NEW.status = 'RECHAZADA' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.audit_events
        WHERE ticket_id = NEW.ticket_id
          AND action IN ('PARTICIPACION_RECHAZADA', 'SHARE_REJECTED')
          AND created_at >= now() - interval '2 seconds'
      ) THEN
        v_actor := COALESCE(auth.uid(), NEW.user_id);
        INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
        VALUES (
          NEW.ticket_id,
          v_actor,
          v_ticket.owner_id,
          'SHARE_REJECTED',
          NEW.percentage,
          jsonb_build_object(
            'ticket_number', v_ticket.number,
            'draw_name', v_ticket.draw_name,
            'draw_date', v_ticket.draw_date,
            'percentage', NEW.percentage,
            'actor_name', public._audit_actor_name(v_actor),
            'target_name', public._audit_actor_name(v_ticket.owner_id)
          )
        );
      END IF;
    ELSIF NEW.status = 'CANCELADA' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.audit_events
        WHERE ticket_id = NEW.ticket_id
          AND action IN ('PARTICIPACION_CANCELADA', 'SHARE_CANCELLED')
          AND created_at >= now() - interval '2 seconds'
      ) THEN
        v_actor := COALESCE(auth.uid(), v_ticket.owner_id);
        INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
        VALUES (
          NEW.ticket_id,
          v_actor,
          NEW.user_id,
          'SHARE_CANCELLED',
          NEW.percentage,
          jsonb_build_object(
            'ticket_number', v_ticket.number,
            'draw_name', v_ticket.draw_name,
            'draw_date', v_ticket.draw_date,
            'percentage', NEW.percentage,
            'actor_name', public._audit_actor_name(v_actor),
            'target_name', public._audit_actor_name(NEW.user_id)
          )
        );
      END IF;
    END IF;
  END IF;

  IF OLD.prize_paid_confirmed IS DISTINCT FROM NEW.prize_paid_confirmed
     AND NEW.prize_paid_confirmed = true THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.audit_events
      WHERE ticket_id = NEW.ticket_id
        AND action IN ('COBRO_PREMIO_CONFIRMADO', 'SHARE_SETTLED')
        AND created_at >= now() - interval '2 seconds'
    ) THEN
      v_actor := COALESCE(auth.uid(), NEW.user_id);
      INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, percentage, metadata)
      VALUES (
        NEW.ticket_id,
        v_actor,
        v_ticket.owner_id,
        'SHARE_SETTLED',
        NEW.percentage,
        jsonb_build_object(
          'ticket_number', v_ticket.number,
          'draw_name', v_ticket.draw_name,
          'draw_date', v_ticket.draw_date,
          'percentage', NEW.percentage,
          'actor_name', public._audit_actor_name(v_actor),
          'target_name', public._audit_actor_name(v_ticket.owner_id)
        )
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ownership_share ON public.ownership_shares;
CREATE CONSTRAINT TRIGGER trg_audit_ownership_share
  AFTER INSERT OR UPDATE ON public.ownership_shares
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_ownership_share_fn();

-- 8. Trigger: Certificación digital y subida de anverso (ticket_certifications)
CREATE OR REPLACE FUNCTION public.audit_ticket_certification_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_ticket public.tickets%ROWTYPE;
  v_actor uuid;
BEGIN
  SELECT * INTO v_ticket FROM public.tickets WHERE id = NEW.ticket_id;
  v_actor := COALESCE(auth.uid(), NEW.custodian_user_id, v_ticket.owner_id);
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.photo_path IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.photo_path IS DISTINCT FROM NEW.photo_path) THEN
    INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
    VALUES (
      NEW.ticket_id,
      v_actor,
      'ANVERSO_UPLOADED',
      jsonb_build_object(
        'ticket_number', v_ticket.number,
        'draw_name', v_ticket.draw_name,
        'draw_date', v_ticket.draw_date,
        'photo_path', NEW.photo_path,
        'photo_sha256', NEW.photo_sha256,
        'actor_name', COALESCE(NULLIF(trim(NEW.custodian_name), ''), public._audit_actor_name(v_actor))
      )
    );
  END IF;

  IF NEW.signed_at IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.signed_at IS DISTINCT FROM NEW.signed_at) THEN
    INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
    VALUES (
      NEW.ticket_id,
      v_actor,
      'CUSTODY_CERTIFIED',
      jsonb_build_object(
        'ticket_number', v_ticket.number,
        'draw_name', v_ticket.draw_name,
        'draw_date', v_ticket.draw_date,
        'method', COALESCE(NEW.cert_method, 'digital'),
        'verification_code', NEW.verification_code,
        'cert_serial', NEW.cert_serial,
        'actor_name', COALESCE(NULLIF(trim(NEW.custodian_name), ''), public._audit_actor_name(v_actor))
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_ticket_certification ON public.ticket_certifications;
CREATE TRIGGER trg_audit_ticket_certification
  AFTER INSERT OR UPDATE ON public.ticket_certifications
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_ticket_certification_fn();

-- 9. Trigger: Firma manuscrita (ticket_handwritten_signatures)
CREATE OR REPLACE FUNCTION public.audit_handwritten_signature_fn()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_ticket public.tickets%ROWTYPE;
  v_actor uuid;
  v_action text;
  v_actor_name text;
BEGIN
  SELECT * INTO v_ticket FROM public.tickets WHERE id = NEW.ticket_id;
  v_actor := COALESCE(auth.uid(), NEW.signer_user_id, v_ticket.owner_id);
  IF v_actor IS NULL THEN
    RETURN NEW;
  END IF;

  v_actor_name := COALESCE(NULLIF(trim(NEW.full_name), ''), public._audit_actor_name(v_actor));

  IF NEW.photo_path IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.audit_events
    WHERE ticket_id = NEW.ticket_id
      AND action = 'ANVERSO_UPLOADED'
      AND created_at >= now() - interval '2 seconds'
  ) THEN
    INSERT INTO public.audit_events (ticket_id, actor_id, action, metadata)
    VALUES (
      NEW.ticket_id,
      v_actor,
      'ANVERSO_UPLOADED',
      jsonb_build_object(
        'ticket_number', v_ticket.number,
        'draw_name', v_ticket.draw_name,
        'draw_date', v_ticket.draw_date,
        'photo_path', NEW.photo_path,
        'photo_sha256', NEW.photo_sha256,
        'actor_name', v_actor_name
      )
    );
  END IF;

  v_action := CASE
    WHEN UPPER(COALESCE(NEW.signer_role, '')) IN ('DEPOSITARIO', 'PROPIETARIO')
      THEN 'HANDWRITTEN_CUSTODY_SIGNED'
    ELSE 'HANDWRITTEN_SHARE_SIGNED'
  END;

  INSERT INTO public.audit_events (ticket_id, actor_id, target_user_id, action, metadata)
  VALUES (
    NEW.ticket_id,
    v_actor,
    CASE WHEN v_action = 'HANDWRITTEN_SHARE_SIGNED' THEN v_ticket.owner_id ELSE NULL END,
    v_action,
    jsonb_build_object(
      'ticket_number', v_ticket.number,
      'draw_name', v_ticket.draw_name,
      'draw_date', v_ticket.draw_date,
      'method', 'handwritten',
      'verification_code', NEW.verification_code,
      'signer_role', NEW.signer_role,
      'actor_name', v_actor_name
    )
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_handwritten_signature ON public.ticket_handwritten_signatures;
CREATE TRIGGER trg_audit_handwritten_signature
  AFTER INSERT ON public.ticket_handwritten_signatures
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_handwritten_signature_fn();

-- ROLLBACK:
-- DROP TRIGGER IF EXISTS trg_audit_handwritten_signature ON public.ticket_handwritten_signatures;
-- DROP FUNCTION IF EXISTS public.audit_handwritten_signature_fn();
-- DROP TRIGGER IF EXISTS trg_audit_ticket_certification ON public.ticket_certifications;
-- DROP FUNCTION IF EXISTS public.audit_ticket_certification_fn();
-- DROP TRIGGER IF EXISTS trg_audit_ownership_share ON public.ownership_shares;
-- DROP FUNCTION IF EXISTS public.audit_ownership_share_fn();
-- DROP TRIGGER IF EXISTS trg_audit_ticket_delete ON public.tickets;
-- DROP FUNCTION IF EXISTS public.audit_ticket_delete_fn();
-- DROP TRIGGER IF EXISTS trg_audit_ticket_update ON public.tickets;
-- DROP FUNCTION IF EXISTS public.audit_ticket_update_fn();
-- DROP TRIGGER IF EXISTS trg_audit_ticket_insert ON public.tickets;
-- DROP FUNCTION IF EXISTS public.audit_ticket_insert_fn();
-- DROP FUNCTION IF EXISTS public._audit_actor_name(uuid);
-- DROP POLICY IF EXISTS "audit_events_select" ON public.audit_events;
-- CREATE POLICY "audit_events_select" ON public.audit_events FOR SELECT TO authenticated USING (user_can_access_ticket(ticket_id));
-- ALTER TABLE public.audit_events DROP CONSTRAINT IF EXISTS audit_events_ticket_id_fkey;
-- DELETE FROM public.audit_events WHERE ticket_id IS NULL;
-- ALTER TABLE public.audit_events ALTER COLUMN ticket_id SET NOT NULL;
-- ALTER TABLE public.audit_events ADD CONSTRAINT audit_events_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES public.tickets(id) ON DELETE CASCADE;
