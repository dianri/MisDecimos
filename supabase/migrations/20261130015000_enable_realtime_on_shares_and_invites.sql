-- =============================================================================
-- Migración: 20261130015000_enable_realtime_on_shares_and_invites.sql
-- Propósito:
--   1. Configurar REPLICA IDENTITY FULL en ownership_shares, pending_invites
--      y tickets para que los filtros Realtime por ticket_id / id funcionen
--      de forma fiable en INSERT, UPDATE y DELETE.
--   2. Asegurar de forma idempotente que las tres tablas estén publicadas en
--      supabase_realtime.
-- =============================================================================

ALTER TABLE public.ownership_shares REPLICA IDENTITY FULL;
ALTER TABLE public.pending_invites REPLICA IDENTITY FULL;
ALTER TABLE public.tickets REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'ownership_shares'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.ownership_shares;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'pending_invites'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.pending_invites;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'tickets'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.tickets;
  END IF;
END $$;

-- ROLLBACK:
-- ALTER TABLE public.ownership_shares REPLICA IDENTITY DEFAULT;
-- ALTER TABLE public.pending_invites REPLICA IDENTITY DEFAULT;
-- ALTER TABLE public.tickets REPLICA IDENTITY DEFAULT;
