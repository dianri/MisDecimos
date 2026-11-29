-- Añadir registro de aceptación de Términos y Condiciones a public.profiles
alter table public.profiles
  add column if not exists terms_accepted_at timestamptz null,
  add column if not exists terms_version text null;

-- ROLLBACK:
-- alter table public.profiles drop column if exists terms_version;
-- alter table public.profiles drop column if exists terms_accepted_at;
