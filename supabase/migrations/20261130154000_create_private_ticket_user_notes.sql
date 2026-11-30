-- =============================================================================
-- Migración: 20261130154000_create_private_ticket_user_notes.sql
-- Propósito:
--   1. Crear la tabla public.ticket_user_notes para notas privadas por usuario.
--   2. Migrar cualquier nota existente en public.tickets.notes al propietario
--      correspondiente y eliminar la columna compartida public.tickets.notes.
--   3. Activar RLS estrictamente aislada por usuario (user_id = auth.uid())
--      para SELECT, INSERT, UPDATE y DELETE.
--   4. Añadir trigger automático para updated_at.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ticket_user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notes text NOT NULL CHECK (char_length(trim(notes)) > 0 AND char_length(notes) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_user_notes_ticket_user_unique UNIQUE (ticket_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_ticket_user_notes_ticket_user
  ON public.ticket_user_notes(ticket_id, user_id);

-- Migrar notas existentes de public.tickets.notes hacia ticket_user_notes
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'tickets'
      AND column_name = 'notes'
  ) THEN
    INSERT INTO public.ticket_user_notes (ticket_id, user_id, notes)
    SELECT id, owner_id, left(trim(notes), 2000)
    FROM public.tickets
    WHERE notes IS NOT NULL
      AND char_length(trim(notes)) > 0
    ON CONFLICT (ticket_id, user_id) DO UPDATE
      SET notes = EXCLUDED.notes,
          updated_at = now();
  END IF;
END $$;

ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_notes_max_length;
ALTER TABLE public.tickets DROP COLUMN IF EXISTS notes;

-- RLS estrictamente aislada al propio usuario
ALTER TABLE public.ticket_user_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ticket_user_notes_select" ON public.ticket_user_notes;
CREATE POLICY "ticket_user_notes_select" ON public.ticket_user_notes
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "ticket_user_notes_insert" ON public.ticket_user_notes;
CREATE POLICY "ticket_user_notes_insert" ON public.ticket_user_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1 FROM public.tickets t
        WHERE t.id = ticket_id AND t.owner_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.ownership_shares s
        WHERE s.ticket_id = ticket_id AND s.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "ticket_user_notes_update" ON public.ticket_user_notes;
CREATE POLICY "ticket_user_notes_update" ON public.ticket_user_notes
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "ticket_user_notes_delete" ON public.ticket_user_notes;
CREATE POLICY "ticket_user_notes_delete" ON public.ticket_user_notes
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- Trigger de actualización automática de updated_at
CREATE OR REPLACE FUNCTION public.set_ticket_user_notes_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ticket_user_notes_updated_at ON public.ticket_user_notes;
CREATE TRIGGER trg_ticket_user_notes_updated_at
  BEFORE UPDATE ON public.ticket_user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_ticket_user_notes_updated_at();

-- ROLLBACK:
-- DROP TRIGGER IF EXISTS trg_ticket_user_notes_updated_at ON public.ticket_user_notes;
-- DROP FUNCTION IF EXISTS public.set_ticket_user_notes_updated_at();
-- ALTER TABLE public.tickets ADD COLUMN IF NOT EXISTS notes text NULL;
-- ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_notes_max_length;
-- ALTER TABLE public.tickets ADD CONSTRAINT tickets_notes_max_length CHECK (notes IS NULL OR char_length(notes) <= 2000);
-- UPDATE public.tickets t SET notes = n.notes FROM public.ticket_user_notes n WHERE n.ticket_id = t.id AND n.user_id = t.owner_id;
-- DROP TABLE IF EXISTS public.ticket_user_notes;
