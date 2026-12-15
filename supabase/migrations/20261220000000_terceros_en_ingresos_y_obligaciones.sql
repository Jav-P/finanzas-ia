-- Un ingreso o una obligacion puede pertenecer a un fondo de terceros
-- (arriendos de otra persona, y la administracion/servicios que se pagan
-- con ese dinero). No cuentan en el balance ni en el presupuesto del
-- hogar: se llevan en el libro del fondo.
alter table ingresos add column fondo_tercero_id uuid references terceros_fondos (id) on delete set null;
alter table obligaciones add column fondo_tercero_id uuid references terceros_fondos (id) on delete set null;

-- Para poder quitar la salida del fondo si se borra el comprobante del pago.
alter table terceros_movimientos add column pago_id uuid;
create index terceros_movimientos_pago_idx on terceros_movimientos (pago_id);
