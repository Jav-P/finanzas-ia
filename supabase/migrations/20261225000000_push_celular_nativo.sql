-- Avisos en la app de Android: ademas del Web Push del navegador, cada celular
-- con la app instalada se registra con un token de Firebase (FCM). Se guarda en
-- la misma tabla: "endpoint" guarda el token y "tipo" dice de que clase es.
alter table push_suscripciones add column if not exists tipo text not null default 'web';
alter table push_suscripciones alter column p256dh drop not null;
alter table push_suscripciones alter column auth drop not null;
alter table push_suscripciones drop constraint if exists push_suscripciones_tipo_chk;
alter table push_suscripciones add constraint push_suscripciones_tipo_chk check (tipo in ('web', 'fcm'));
