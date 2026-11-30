-- =============================================================================
-- Migración: 20261130151000_add_notes_to_tickets.sql
-- Propósito:
--   1. Añadir la columna notes (text NULL) a public.tickets con longitud máxima
--      de 2000 caracteres (tickets_notes_max_length).
--   2. Garantizar que la política RLS UPDATE de public.tickets permite
--      exclusivamente al propietario (owner_id = auth.uid()) editar las notas
--      en cualquier momento sin afectar a certificaciones ni firmas.
-- =============================================================================

ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS notes text NULL;

ALTER TABLE public.tickets
  DROP CONSTRAINT IF EXISTS tickets_notes_max_length;

ALTER TABLE public.tickets
  ADD CONSTRAINT tickets_notes_max_length
  CHECK (notes IS NULL OR char_length(notes) <= 2000);

DROP POLICY IF EXISTS "tickets_update" ON public.tickets;

CREATE POLICY "tickets_update" ON public.tickets
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- ROLLBACK:
-- ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_notes_max_length;
-- ALTER TABLE public.tickets DROP COLUMN IF EXISTS notes;
