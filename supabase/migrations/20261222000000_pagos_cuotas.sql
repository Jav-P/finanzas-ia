-- Pagos de obligaciones hechos con tarjeta de credito, diferidos a cuotas.
alter table pagos add column cuotas smallint not null default 1 check (cuotas between 1 and 60);
