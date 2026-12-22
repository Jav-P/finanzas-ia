-- Aviso (correo + push) de una sola vez cuando una cuota ya vencio sin pagarse.
alter table obligacion_instancias
  add column if not exists aviso_vencida_enviado boolean not null default false;

-- Las cuotas que ya estan vencidas hoy no deben generar un aviso retroactivo.
update obligacion_instancias set aviso_vencida_enviado = true
  where estado <> 'pagado' and fecha_vencimiento < current_date;
