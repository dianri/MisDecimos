-- =============================================================================
-- Migración: 20261202150200_fix_function_search_path.sql
-- Propósito: fija search_path en las dos funciones de trigger que el análisis de
-- seguridad de Supabase marca como «role mutable search_path». No cambia su lógica.
-- =============================================================================

alter function public.prevent_ticket_legal_events_mutation() set search_path = public;
alter function public.set_ticket_user_notes_updated_at() set search_path = public;

-- =============================================================================
-- ROLLBACK:
-- ALTER FUNCTION public.prevent_ticket_legal_events_mutation() RESET search_path;
-- ALTER FUNCTION public.set_ticket_user_notes_updated_at() RESET search_path;
-- =============================================================================
