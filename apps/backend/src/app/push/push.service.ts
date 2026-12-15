import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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

export interface SuscripcionNavegador {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// Envia avisos al celular (Web Push). Si las claves VAPID no estan
// configuradas el servicio queda apagado y no rompe nada: los
// recordatorios por correo siguen funcionando como antes.
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);
  private readonly publica: string | undefined;
  private readonly activo: boolean;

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
  }

  get clavePublica(): string | null {
    return this.activo ? (this.publica ?? null) : null;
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

  async enviarAUsuario(usuarioId: string, payload: PushPayload): Promise<void> {
    const { data } = await this.supabase.client.from('push_suscripciones').select('*').eq('usuario_id', usuarioId);
    await this.enviar(data ?? [], payload);
  }

  async enviarAHogar(hogarId: string, payload: PushPayload, excluirUsuarioId?: string): Promise<void> {
    const { data } = await this.supabase.client.from('push_suscripciones').select('*').eq('hogar_id', hogarId);
    await this.enviar((data ?? []).filter((f) => f.usuario_id !== excluirUsuarioId), payload);
  }

  private async enviar(
    filas: { id: string; endpoint: string; p256dh: string; auth: string }[],
    payload: PushPayload,
  ): Promise<void> {
    if (!this.activo || !filas.length) return;
    const cuerpo = JSON.stringify(payload);
    for (const fila of filas) {
      try {
        await webpush.sendNotification({ endpoint: fila.endpoint, keys: { p256dh: fila.p256dh, auth: fila.auth } }, cuerpo, {
          TTL: 60 * 60 * 12,
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          // El celular ya no acepta avisos (desinstalaron la app o revocaron el permiso).
          await this.supabase.client.from('push_suscripciones').delete().eq('id', fila.id);
        } else {
          this.logger.warn(`No se pudo enviar el aviso push (${status ?? 'sin codigo'})`);
        }
      }
    }
  }
}
