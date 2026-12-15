-- Compras con tarjeta de credito diferidas a cuotas: el gasto guarda en
-- cuantas cuotas se paga, y cada corte de la tarjeta cobra una parte.
alter table gastos add column cuotas smallint not null default 1 check (cuotas between 1 and 60);
