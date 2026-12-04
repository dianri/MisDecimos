-- Solicitudes para ser tester de la app Android (página pública /testers).
-- Solo la Edge Function `tester-signup` (service_role) lee y escribe esta tabla:
-- RLS activado sin políticas y sin privilegios para anon/authenticated.

CREATE TABLE IF NOT EXISTS public.tester_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  name text CHECK (name IS NULL OR char_length(name) <= 60),
  ip_hash text,
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS tester_signups_email_key ON public.tester_signups (lower(email));
CREATE INDEX IF NOT EXISTS tester_signups_ip_created_idx ON public.tester_signups (ip_hash, created_at DESC);

ALTER TABLE public.tester_signups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tester_signups FROM anon, authenticated;

COMMENT ON TABLE public.tester_signups IS
  'Correos de quienes se apuntan a la prueba cerrada de Google Play desde /testers. Acceso solo vía Edge Function tester-signup.';

-- ROLLBACK:
-- (Borra las solicitudes de testers guardadas.)
-- DROP TABLE IF EXISTS public.tester_signups;
