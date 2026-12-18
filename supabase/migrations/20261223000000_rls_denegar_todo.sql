-- Seguridad: activa RLS en todas las tablas del esquema public.
-- El backend usa la service role key (ignora RLS), y el frontend nunca habla
-- con Supabase directamente. Sin politicas, RLS deja cerradas las tablas para
-- la anon key y para cualquier usuario autenticado de Supabase que intente
-- consultarlas por la API REST publica del proyecto.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;
