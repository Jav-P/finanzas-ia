-- Dinero de terceros: plata que esta en las cuentas del hogar pero no
-- le pertenece (por ejemplo arriendos que se cobran para otra persona).
-- Se lleva en su propio libro: no cuenta como ingreso ni gasto del
-- hogar y se descuenta del patrimonio.
create table terceros_fondos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  nombre text not null,
  monto_esperado numeric(14, 2) check (monto_esperado > 0), -- entrada fija mensual, si la hay
  dia_pago smallint check (dia_pago between 1 and 31),
  activo boolean not null default true,
  created_at timestamptz not null default now()
);

create table terceros_movimientos (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  fondo_id uuid not null references terceros_fondos (id) on delete cascade,
  tipo text not null check (tipo in ('entrada', 'salida')),
  monto numeric(14, 2) not null check (monto > 0),
  fecha date not null,
  descripcion text not null default '',
  cuenta_id uuid references cuentas (id) on delete set null,
  movimiento_id uuid, -- movimiento de cuenta asociado, si se eligio cuenta
  created_at timestamptz not null default now()
);
create index terceros_movimientos_fondo_idx on terceros_movimientos (fondo_id, fecha desc);
