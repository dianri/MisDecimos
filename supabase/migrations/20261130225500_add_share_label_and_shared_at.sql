-- =============================================================================
-- Migración: 20261130225500_add_share_label_and_shared_at.sql
-- Propósito:
--   1. Añadir custom_label (text NULL) y shared_at (timestamptz NULL) de forma
--      idempotente en public.pending_invites y public.ownership_shares para
--      permitir editar alias personalizados de participaciones y registrar el
--      estado visual ENVIADA sin alterar el estado transaccional PENDIENTE.
--   2. Garantizar políticas RLS UPDATE para que el propietario del décimo
--      pueda actualizar custom_label y shared_at en cualquier momento.
-- =============================================================================

ALTER TABLE public.pending_invites
  ADD COLUMN IF NOT EXISTS custom_label text NULL,
  ADD COLUMN IF NOT EXISTS shared_at timestamptz NULL;

ALTER TABLE public.ownership_shares
  ADD COLUMN IF NOT EXISTS custom_label text NULL,
  ADD COLUMN IF NOT EXISTS shared_at timestamptz NULL;

DROP POLICY IF EXISTS "pending_invites_update" ON public.pending_invites;
CREATE POLICY "pending_invites_update" ON public.pending_invites
  FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR accepted_by_user_id = auth.uid()
    OR public.is_ticket_owner(ticket_id)
  )
  WITH CHECK (
    created_by = auth.uid()
    OR accepted_by_user_id = auth.uid()
    OR public.is_ticket_owner(ticket_id)
  );

DROP POLICY IF EXISTS "ownership_shares_update" ON public.ownership_shares;
CREATE POLICY "ownership_shares_update" ON public.ownership_shares
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_ticket_owner(ticket_id)
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.is_ticket_owner(ticket_id)
  );

-- ROLLBACK:
-- ALTER TABLE public.pending_invites DROP COLUMN IF EXISTS shared_at, DROP COLUMN IF EXISTS custom_label;
-- ALTER TABLE public.ownership_shares DROP COLUMN IF EXISTS shared_at, DROP COLUMN IF EXISTS custom_label;
