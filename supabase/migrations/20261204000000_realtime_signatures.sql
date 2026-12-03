-- Firmas en tiempo real (v1.21.2): la ficha del décimo se actualiza cuando alguien firma
-- (certificado digital, firma manuscrita o evento legal) sin recargar la página.
-- Realtime aplica las mismas políticas RLS de SELECT de cada tabla: cada usuario solo
-- recibe los cambios de los décimos que ya puede leer.

alter publication supabase_realtime add table public.ticket_certifications;
alter publication supabase_realtime add table public.ticket_handwritten_signatures;
alter publication supabase_realtime add table public.ticket_legal_events;

-- ROLLBACK: (no borra datos)
-- alter publication supabase_realtime drop table public.ticket_certifications;
-- alter publication supabase_realtime drop table public.ticket_handwritten_signatures;
-- alter publication supabase_realtime drop table public.ticket_legal_events;
