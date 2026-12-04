-- Hasta 3 avisos por correo en /testers: contador de intentos y función atómica para incrementarlo.
-- Solo la usa la Edge Function `tester-signup` (service_role).

ALTER TABLE public.tester_signups
  ADD COLUMN IF NOT EXISTS attempts int NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 3),
  ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.bump_tester_signup(p_email text)
RETURNS int
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  UPDATE public.tester_signups
     SET attempts = attempts + 1,
         last_attempt_at = now()
   WHERE lower(email) = lower(p_email)
     AND attempts < 3
  RETURNING attempts;
$$;

REVOKE EXECUTE ON FUNCTION public.bump_tester_signup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bump_tester_signup(text) TO service_role;

-- ROLLBACK:
-- (Borra el contador de intentos; las solicitudes de testers se conservan.)
-- DROP FUNCTION IF EXISTS public.bump_tester_signup(text);
-- ALTER TABLE public.tester_signups DROP COLUMN IF EXISTS attempts, DROP COLUMN IF EXISTS last_attempt_at;
