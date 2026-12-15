-- Obligaciones de valor variable (servicios publicos): el monto de la
-- obligacion es solo un estimado; el valor real se escribe al pagar.
-- Ademas pueden repetirse cada N meses (agua cada 2 meses, etc.).
alter table obligaciones add column monto_variable boolean not null default false;
alter table obligaciones add column cada_meses smallint not null default 1 check (cada_meses between 1 and 12);
