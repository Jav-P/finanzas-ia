-- 1) Se puede registrar divisas que ya se tenian sin saber a que tasa
--    se compraron (tasa nula); despues se puede completar.
alter table divisa_compras alter column tasa drop not null;

-- 2) TRM propia del hogar para un dia: depende de la app o casa de
--    cambio donde se compra/vende. Si es de hoy, se usa en vez de la
--    del mercado para valorar las divisas.
create table divisa_tasas_hogar (
  hogar_id uuid not null references hogares (id) on delete cascade,
  moneda text not null check (moneda in ('USD', 'EUR')),
  valor_cop numeric(14, 4) not null check (valor_cop > 0),
  fecha date not null,
  primary key (hogar_id, moneda)
);
