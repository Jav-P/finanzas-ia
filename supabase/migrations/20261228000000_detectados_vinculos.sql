-- Relacion recordada entre el "origen" de un movimiento leido del banco y una
-- cuenta de la app. El origen es la terminacion de la tarjeta (d:1234) o, si el
-- aviso no trae numeros, el banco o remitente (b:nequi). La primera vez la
-- persona elige la cuenta; las siguientes se asignan solas.
create table detectados_vinculos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares(id) on delete cascade,
  clave text not null,
  cuenta_id uuid not null references cuentas(id) on delete cascade,
  creado_en timestamptz not null default now(),
  unique (hogar_id, clave)
);

alter table detectados_vinculos enable row level security;
