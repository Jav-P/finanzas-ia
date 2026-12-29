-- Los movimientos leidos de las notificaciones del banco ahora pueden ser
-- ingresos (plata que llega) ademas de gastos. Los existentes son gastos.
alter table movimientos_detectados
  add column tipo text not null default 'gasto' check (tipo in ('gasto', 'ingreso'));
