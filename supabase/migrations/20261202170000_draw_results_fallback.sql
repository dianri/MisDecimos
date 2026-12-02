-- =============================================================================
-- Migración: 20261202170000_draw_results_fallback.sql
-- Propósito: tabla draw_results con el listado completo de premios de un sorteo
-- descargado de una fuente de respaldo (JSON de NumerosLoteriaNavidad, a partir de
-- RTVE). La Edge Function check-prizes la rellena con service_role cuando la API de
-- El País falla, y la usa para comprobar décimos sin consultar la fuente externa una
-- vez por usuario. Se conserva como archivo del sorteo una vez terminado.
--   - prizes: { "NNNNN": céntimos por décimo } solo con los números premiados.
--   - source_status: estado publicado por la fuente (2 terminado, 3 lista oficial
--     disponible, 4 verificado). Lo que sale de aquí se registra como 'provisional'.
-- Sin acceso desde la app: RLS activado y sin políticas; permisos solo para service_role.
-- Tabla nueva: no afecta a ningún registro existente.
-- =============================================================================

create table if not exists public.draw_results (
  draw_date date not null,
  draw_type text not null,
  source text not null,
  draw_year integer not null,
  source_status integer not null,
  prizes jsonb not null,
  prize_count integer not null,
  fetched_at timestamptz not null default now(),
  source_updated_at timestamptz,
  primary key (draw_date, draw_type, source)
);

comment on table public.draw_results is
  'Listados completos de premios por sorteo descargados de fuentes de respaldo (solo servidor).';

alter table public.draw_results enable row level security;

revoke all on table public.draw_results from public, anon, authenticated;
grant select, insert, update on table public.draw_results to service_role;

-- =============================================================================
-- ROLLBACK:
-- DROP TABLE IF EXISTS public.draw_results;
-- (Borra los listados descargados; se pueden volver a descargar de la fuente mientras
--  siga publicándolos.)
-- =============================================================================
