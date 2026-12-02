-- =============================================================================
-- Migración: 20261202100300_restrict_legacy_prize_check_rpc.sql
-- Propósito:
--   Quitar a los usuarios el permiso de ejecutar la sobrecarga antigua
--   record_ticket_prize_check(uuid, bigint, text, text), que aceptaba el
--   importe del premio desde el cliente. Se aplica DESPUÉS de desplegar la
--   nueva check-prizes, que usa la sobrecarga de 5 parámetros (service_role).
--   La función no se borra para poder revertir al instante.
-- =============================================================================

revoke execute on function public.record_ticket_prize_check(uuid, bigint, text, text) from public, anon, authenticated;
grant execute on function public.record_ticket_prize_check(uuid, bigint, text, text) to service_role;

notify pgrst, 'reload schema';

-- =============================================================================
-- ROLLBACK:
-- GRANT EXECUTE ON FUNCTION public.record_ticket_prize_check(uuid, bigint, text, text) TO public, anon, authenticated;
-- NOTIFY pgrst, 'reload schema';
-- =============================================================================
