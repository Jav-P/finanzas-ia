// Ruta relativa: en produccion el backend sirve el front compilado desde
// el mismo origen (mismo dominio y puerto), asi que "/api" ya apunta al
// lugar correcto sin importar el host. En desarrollo, el dev-server de
// Angular (ver proxy.conf.json) reenvia "/api" al backend en el puerto
// 3010 — incluyendo cuando se accede desde otro dispositivo de la red
// local, porque el proxy corre en el mismo servidor que sirve el front.
//
// Dentro de la app de Android (Capacitor) la pagina se sirve desde el propio
// celular (https://localhost), asi que ahi "/api" no existe: se usa la
// direccion publica del backend.
import { Capacitor } from '@capacitor/core';

export const SERVIDOR = 'https://finanzasenpareja.com';
export const ES_APP_NATIVA = Capacitor.isNativePlatform();
export const API_URL = ES_APP_NATIVA ? `${SERVIDOR}/api` : '/api';
