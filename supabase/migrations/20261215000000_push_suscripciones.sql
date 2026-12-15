-- Suscripciones Web Push: una fila por navegador/celular de cada persona.
-- El endpoint identifica al dispositivo; si el usuario vuelve a activar
-- los avisos en el mismo celular se actualiza la fila en vez de duplicarla.
create table push_suscripciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null,
  hogar_id uuid not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  creado_en timestamptz not null default now()
);

create index push_suscripciones_usuario_idx on push_suscripciones (usuario_id);
create index push_suscripciones_hogar_idx on push_suscripciones (hogar_id);
