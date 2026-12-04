-- Mensajes de ayuda/sugerencias enviados desde la pantalla /ayuda (Edge Function support-message).
-- Solo la service_role (la Edge Function) lee y escribe: RLS activo, sin políticas y sin permisos
-- para anon/authenticated. El límite de envíos por usuario se calcula contando filas de esta tabla.

CREATE TABLE IF NOT EXISTS public.support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('duda', 'sugerencia', 'error', 'otro')),
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 100),
  message text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  app_version text CHECK (app_version IS NULL OR char_length(app_version) <= 20),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_messages_user_created_idx
  ON public.support_messages (user_id, created_at DESC);

ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.support_messages FROM anon, authenticated;

-- ROLLBACK:
-- (borra los mensajes de ayuda guardados; no afecta a ningún otro dato)
-- DROP TABLE IF EXISTS public.support_messages;
