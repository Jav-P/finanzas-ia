-- Gastos detectados en las notificaciones del banco (app de Android).
-- El celular interpreta la notificacion y manda SOLO estos datos (nunca el texto
-- del mensaje). Quedan "por confirmar" hasta que alguien del hogar los acepta.

-- Ultimos 4 digitos de la tarjeta/cuenta, para saber a cual cuenta pertenece cada movimiento.
alter table cuentas add column if not exists ultimos4 text;
alter table cuentas drop constraint if exists cuentas_ultimos4_chk;
alter table cuentas add constraint cuentas_ultimos4_chk check (ultimos4 is null or ultimos4 ~ '^[0-9]{4}$');

create table movimientos_detectados (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares(id) on delete cascade,
  usuario_id uuid not null,
  monto numeric(16, 2) not null check (monto > 0),
  moneda text not null default 'COP' check (moneda in ('COP', 'USD', 'EUR')),
  comercio text,
  ultimos4 text check (ultimos4 is null or ultimos4 ~ '^[0-9]{4}$'),
  cuenta_id uuid references cuentas(id) on delete set null,
  banco text,
  ocurrido_en timestamptz not null,
  -- Identifica la notificacion de origen: reenviarla no crea un duplicado.
  id_origen text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'confirmado', 'descartado')),
  gasto_id uuid references gastos(id) on delete set null,
  creado_en timestamptz not null default now(),
  unique (hogar_id, id_origen)
);

create index movimientos_detectados_hogar_estado_idx on movimientos_detectados (hogar_id, estado, ocurrido_en desc);

alter table movimientos_detectados enable row level security;
