-- v1.42.0: el nombre que el propietario pone a una participación pasa a ser una NOTA PRIVADA.
--
-- Antes el alias se guardaba en ownership_shares.custom_label / pending_invites.custom_label,
-- columnas que los demás partícipes pueden leer, y la app lo mostraba en el reparto, en
-- «Acuerdo» y en el PDF en lugar del nombre real. Ahora:
--   1. Tabla share_owner_notes: solo la lee y escribe el propietario del décimo.
--   2. Se copian los alias existentes y se vacían las columnas antiguas (que ya no se usan).
--   3. Si una cuenta se elimina (profiles.deleted_at), se borran sus notas.

CREATE TABLE public.share_owner_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  target_type text NOT NULL CHECK (target_type IN ('share', 'invite')),
  target_id uuid NOT NULL,
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_type, target_id)
);

CREATE INDEX share_owner_notes_ticket_idx ON public.share_owner_notes (ticket_id);

ALTER TABLE public.share_owner_notes ENABLE ROW LEVEL SECURITY;

-- Solo el propietario del décimo, y solo sobre participaciones/invitaciones de ese décimo
CREATE POLICY share_owner_notes_select ON public.share_owner_notes
  FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_id AND t.owner_id = auth.uid())
  );

CREATE POLICY share_owner_notes_insert ON public.share_owner_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_id AND t.owner_id = auth.uid())
    AND (
      (target_type = 'share' AND EXISTS (
        SELECT 1 FROM public.ownership_shares s WHERE s.id = target_id AND s.ticket_id = share_owner_notes.ticket_id))
      OR (target_type = 'invite' AND EXISTS (
        SELECT 1 FROM public.pending_invites i WHERE i.id = target_id AND i.ticket_id = share_owner_notes.ticket_id))
    )
  );

CREATE POLICY share_owner_notes_update ON public.share_owner_notes
  FOR UPDATE TO authenticated
  USING (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_id AND t.owner_id = auth.uid())
  )
  WITH CHECK (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_id AND t.owner_id = auth.uid())
    AND (
      (target_type = 'share' AND EXISTS (
        SELECT 1 FROM public.ownership_shares s WHERE s.id = target_id AND s.ticket_id = share_owner_notes.ticket_id))
      OR (target_type = 'invite' AND EXISTS (
        SELECT 1 FROM public.pending_invites i WHERE i.id = target_id AND i.ticket_id = share_owner_notes.ticket_id))
    )
  );

CREATE POLICY share_owner_notes_delete ON public.share_owner_notes
  FOR DELETE TO authenticated
  USING (
    owner_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.tickets t WHERE t.id = ticket_id AND t.owner_id = auth.uid())
  );

REVOKE ALL ON public.share_owner_notes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.share_owner_notes TO authenticated;

CREATE OR REPLACE FUNCTION public.touch_share_owner_notes_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER share_owner_notes_touch_updated_at
  BEFORE UPDATE ON public.share_owner_notes
  FOR EACH ROW EXECUTE FUNCTION public.touch_share_owner_notes_updated_at();

-- Copiar los alias existentes como notas privadas del propietario del décimo
INSERT INTO public.share_owner_notes (ticket_id, owner_id, target_type, target_id, note)
SELECT s.ticket_id, t.owner_id, 'share', s.id, left(btrim(s.custom_label), 80)
FROM public.ownership_shares s
JOIN public.tickets t ON t.id = s.ticket_id
WHERE s.custom_label IS NOT NULL AND btrim(s.custom_label) <> ''
ON CONFLICT (target_type, target_id) DO NOTHING;

INSERT INTO public.share_owner_notes (ticket_id, owner_id, target_type, target_id, note)
SELECT i.ticket_id, t.owner_id, 'invite', i.id, left(btrim(i.custom_label), 80)
FROM public.pending_invites i
JOIN public.tickets t ON t.id = i.ticket_id
WHERE i.custom_label IS NOT NULL AND btrim(i.custom_label) <> ''
ON CONFLICT (target_type, target_id) DO NOTHING;

-- Vaciar las columnas antiguas, legibles por los demás partícipes (los triggers guard_client_*
-- no actúan: la migración no se ejecuta con un rol de la API)
UPDATE public.ownership_shares SET custom_label = NULL WHERE custom_label IS NOT NULL;
UPDATE public.pending_invites SET custom_label = NULL WHERE custom_label IS NOT NULL;

-- Al eliminarse una cuenta, borrar sus notas privadas (trigger defensivo: solo actúa al
-- pasar deleted_at de NULL a una fecha; el resto de actualizaciones de perfiles vuelve al instante)
CREATE OR REPLACE FUNCTION public.purge_share_owner_notes_on_account_deletion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.deleted_at IS NULL OR OLD.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  DELETE FROM public.share_owner_notes WHERE owner_id = NEW.id;
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.purge_share_owner_notes_on_account_deletion() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER profiles_purge_share_owner_notes
  AFTER UPDATE OF deleted_at ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.purge_share_owner_notes_on_account_deletion();

-- ROLLBACK:
-- (Devuelve todas las notas a las columnas antiguas, donde vuelven a ser legibles por los
--  partícipes, y borra la tabla. Las notas de cuentas ya eliminadas no se recuperan.)
-- UPDATE public.ownership_shares s SET custom_label = n.note
--   FROM public.share_owner_notes n WHERE n.target_type = 'share' AND n.target_id = s.id;
-- UPDATE public.pending_invites i SET custom_label = n.note
--   FROM public.share_owner_notes n WHERE n.target_type = 'invite' AND n.target_id = i.id;
-- DROP TRIGGER IF EXISTS profiles_purge_share_owner_notes ON public.profiles;
-- DROP FUNCTION IF EXISTS public.purge_share_owner_notes_on_account_deletion();
-- DROP TRIGGER IF EXISTS share_owner_notes_touch_updated_at ON public.share_owner_notes;
-- DROP FUNCTION IF EXISTS public.touch_share_owner_notes_updated_at();
-- DROP TABLE IF EXISTS public.share_owner_notes;
