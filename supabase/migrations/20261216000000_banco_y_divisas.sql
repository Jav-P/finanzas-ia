-- Banco de cada cuenta (para mostrar su logo) y compra/venta de divisas.
--
-- divisa_compras: cada compra es un "lote" con lo que se pago (tasa).
-- "restante" es lo que aun no se ha vendido; las ventas consumen los
-- lotes mas viejos primero (FIFO) y guardan la ganancia o perdida.

alter table cuentas add column banco text;
alter table cuentas add column logo_url text;

create table divisa_compras (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  moneda text not null check (moneda in ('USD', 'EUR')),
  cantidad numeric(14, 2) not null check (cantidad > 0),
  restante numeric(14, 2) not null check (restante >= 0),
  tasa numeric(14, 4) not null check (tasa > 0),
  fecha date not null,
  created_at timestamptz not null default now()
);
create index divisa_compras_hogar_idx on divisa_compras (hogar_id, moneda, fecha);

create table divisa_ventas (
  id uuid primary key default gen_random_uuid(),
  hogar_id uuid not null references hogares (id) on delete cascade,
  moneda text not null check (moneda in ('USD', 'EUR')),
  cantidad numeric(14, 2) not null check (cantidad > 0),
  tasa numeric(14, 4) not null check (tasa > 0),
  fecha date not null,
  resultado numeric(14, 2) not null, -- ganancia (+) o perdida (-) en COP
  created_at timestamptz not null default now()
);
create index divisa_ventas_hogar_idx on divisa_ventas (hogar_id, fecha desc);
