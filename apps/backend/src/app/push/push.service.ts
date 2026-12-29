import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import * as webpush from 'web-push';
import { SupabaseService } from '../supabase/supabase.service';

export interface PushPayload {
  titulo: string;
  cuerpo: string;
  // Ruta de la app que se abre al tocar el aviso (por ejemplo "/pagos").
  url?: string;
  // Avisos con la misma etiqueta se reemplazan entre si en vez de apilarse.
  tag?: string;
  acciones?: { accion: string; titulo: string }[];
}

// Resultado de un envio, para poder explicar por que un aviso no llego.
export interface ResultadoEnvio {
  canal: 'celular' | 'navegador';
  estado: string; // 'enviado' o el motivo del fallo
}

export interface SuscripcionNavegador {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// Envia avisos al navegador (Web Push) y a la app de Android (Firebase, FCM).
// Cada canal se apaga solo si no esta configurado (VAPID_* para la web,
// FIREBASE_SERVICE_ACCOUNT para la app) y no rompe nada: los recordatorios
// por correo siguen funcionando como antes.
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publica: string | undefined;
  private readonly activo: boolean;
  private fcmActivo = false;

  constructor(
    private readonly supabase: SupabaseService,
    config: ConfigService,
  ) {
    this.publica = config.get<string>('VAPID_PUBLIC_KEY');
    const privada = config.get<string>('VAPID_PRIVATE_KEY');
    const contacto = config.get<string>('VAPID_SUBJECT') ?? 'mailto:soporte@finanzasenpareja.com';
    this.activo = !!(this.publica && privada);
    if (this.activo) {
      webpush.setVapidDetails(contacto, this.publica!, privada!);
    } else {
      this.logger.warn('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY sin configurar: los avisos push estan apagados');
    }
    this.iniciarFirebase(config.get<string>('FIREBASE_SERVICE_ACCOUNT'));
  }

  private iniciarFirebase(cuenta: string | undefined): void {
    if (!cuenta) {
      this.logger.warn('FIREBASE_SERVICE_ACCOUNT sin configurar: los avisos a la app de Android estan apagados');
      return;
    }
    try {
      // Acepta el JSON tal cual o codificado en base64 (mas facil de pegar en Railway).
      const texto = cuenta.trim().startsWith('{') ? cuenta : Buffer.from(cuenta, 'base64').toString('utf8');
      if (!getApps().length) initializeApp({ credential: cert(JSON.parse(texto)) });
      this.fcmActivo = true;
    } catch {
      this.logger.error('FIREBASE_SERVICE_ACCOUNT no es valido: los avisos a la app de Android estan apagados');
    }
  }

  get fcmDisponible(): boolean {
    return this.fcmActivo;
  }

  get clavePublica(): string | null {
    return this.activo ? (this.publica ?? null) : null;
  }

  // Celular con la app de Android: el token de Firebase hace de "endpoint".
  async suscribirCelular(usuarioId: string, hogarId: string, token: string): Promise<void> {
    const { error } = await this.supabase.client.from('push_suscripciones').upsert(
      { usuario_id: usuarioId, hogar_id: hogarId, endpoint: token, tipo: 'fcm', p256dh: null, auth: null },
      { onConflict: 'endpoint' },
    );
    if (error) throw new Error(error.message);
  }

  async suscribir(usuarioId: string, hogarId: string, s: SuscripcionNavegador): Promise<void> {
    const { error } = await this.supabase.client.from('push_suscripciones').upsert(
      { usuario_id: usuarioId, hogar_id: hogarId, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth },
      { onConflict: 'endpoint' },
    );
    if (error) throw new Error(error.message);
  }

  // Solo borra si la suscripcion es de quien lo pide.
  async desuscribir(usuarioId: string, endpoint: string): Promise<void> {
    await this.supabase.client.from('push_suscripciones').delete().eq('usuario_id', usuarioId).eq('endpoint', endpoint);
  }

  async tieneSuscripcion(usuarioId: string): Promise<boolean> {
    const { count } = await this.supabase.client
      .from('push_suscripciones')
      .select('id', { count: 'exact', head: true })
      .eq('usuario_id', usuarioId);
    return (count ?? 0) > 0;
  }

  async enviarAUsuario(usuarioId: string, payload: PushPayload): Promise<ResultadoEnvio[]> {
    const { data } = await this.supabase.client.from('push_suscripciones').select('*').eq('usuario_id', usuarioId);
    return this.enviar(data ?? [], payload);
  }

  async enviarAHogar(hogarId: string, payload: PushPayload, excluirUsuarioId?: string): Promise<void> {
    const { data } = await this.supabase.client.from('push_suscripciones').select('*').eq('hogar_id', hogarId);
    await this.enviar((data ?? []).filter((f) => f.usuario_id !== excluirUsuarioId), payload);
  }

  private async enviar(
    filas: { id: string; endpoint: string; p256dh: string | null; auth: string | null; tipo?: string }[],
    payload: PushPayload,
  ): Promise<ResultadoEnvio[]> {
    const resultados: ResultadoEnvio[] = [];
    for (const fila of filas) {
      if (fila.tipo === 'fcm') resultados.push({ canal: 'celular', estado: await this.enviarFcm(fila, payload) });
      else resultados.push({ canal: 'navegador', estado: await this.enviarWeb(fila, payload) });
    }
    return resultados;
  }

  private async enviarWeb(
    fila: { id: string; endpoint: string; p256dh: string | null; auth: string | null },
    payload: PushPayload,
  ): Promise<string> {
    if (!this.activo || !fila.p256dh || !fila.auth) return 'servidor-sin-vapid';
    try {
      await webpush.sendNotification({ endpoint: fila.endpoint, keys: { p256dh: fila.p256dh, auth: fila.auth } }, JSON.stringify(payload), {
        TTL: 60 * 60 * 12,
      });
      return 'enviado';
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // El celular ya no acepta avisos (desinstalaron la app o revocaron el permiso).
        await this.supabase.client.from('push_suscripciones').delete().eq('id', fila.id);
        return 'dispositivo-desconocido';
      }
      this.logger.warn(`No se pudo enviar el aviso push (${status ?? 'sin codigo'})`);
      return `error-${status ?? 'desconocido'}`;
    }
  }

  private async enviarFcm(fila: { id: string; endpoint: string }, payload: PushPayload): Promise<string> {
    if (!this.fcmActivo) return 'servidor-sin-firebase';
    try {
      await getMessaging().send({
        token: fila.endpoint,
        notification: { title: payload.titulo, body: payload.cuerpo },
        data: { url: payload.url ?? '/', ...(payload.tag ? { tag: payload.tag } : {}) },
        android: { priority: 'high', ttl: 12 * 60 * 60 * 1000, notification: { channelId: 'avisos', ...(payload.tag ? { tag: payload.tag } : {}) } },
      });
      return 'enviado';
    } catch (e) {
      const codigo = (e as { code?: string }).code ?? '';
      if (codigo.includes('registration-token-not-registered') || codigo.includes('invalid-registration-token') || codigo.includes('invalid-argument')) {
        await this.supabase.client.from('push_suscripciones').delete().eq('id', fila.id);
        return 'dispositivo-desconocido';
      }
      const detalle = (e as { message?: string }).message ?? '';
      this.logger.error(`No se pudo enviar el aviso a la app (${codigo || 'sin codigo'}): ${detalle}`);
      return codigo || 'error-desconocido';
    }
  }
}
