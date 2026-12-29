import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PushController } from './push.controller';
import { PushService } from './push.service';

function crearSupabase() {
  const llamadas: { tabla: string; op: string; args: unknown[] }[] = [];
  const cadena = (tabla: string, op: string, args: unknown[]) => {
    llamadas.push({ tabla, op, args });
    const c: Record<string, unknown> = {};
    for (const m of ['eq', 'select', 'delete', 'upsert']) c[m] = (...a: unknown[]) => (llamadas.push({ tabla, op: m, args: a }), c);
    c['then'] = (ok: (v: unknown) => void) => ok({ data: [], count: 0, error: null });
    return c;
  };
  return { client: { from: (tabla: string) => ({ upsert: (...a: unknown[]) => cadena(tabla, 'upsert', a), delete: (...a: unknown[]) => cadena(tabla, 'delete', a), select: (...a: unknown[]) => cadena(tabla, 'select', a) }) }, llamadas };
}

describe('Push', () => {
  const usuario = { id: 'u1' } as never;

  it('queda apagado sin claves VAPID y no revienta al enviar', async () => {
    const { client } = crearSupabase();
    const push = new PushService({ client } as never, new ConfigService({}));
    expect(push.clavePublica).toBeNull();
    await expect(push.enviarAHogar('h1', { titulo: 'x', cuerpo: 'y' })).resolves.toBeUndefined();
    const controller = new PushController(push);
    expect(await controller.estado(usuario)).toEqual({ disponible: false, clavePublica: null, celularDisponible: false, activado: false });
  });

  it('rechaza suscripciones invalidas', async () => {
    const { client } = crearSupabase();
    const controller = new PushController(new PushService({ client } as never, new ConfigService({})));
    await expect(controller.suscribir(usuario, 'h1', { endpoint: 'http://inseguro', keys: { p256dh: 'a', auth: 'b' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.suscribir(usuario, 'h1', { endpoint: 'https://x', keys: { p256dh: '', auth: 'b' } })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('desuscribir solo borra las del propio usuario', async () => {
    const { client, llamadas } = crearSupabase();
    const push = new PushService({ client } as never, new ConfigService({}));
    await push.desuscribir('u1', 'https://x/e');
    const eqs = llamadas.filter((l) => l.op === 'eq').map((l) => l.args);
    expect(eqs).toEqual([['usuario_id', 'u1'], ['endpoint', 'https://x/e']]);
  });

  it('registra el token de la app de Android y rechaza tokens invalidos', async () => {
    const { client, llamadas } = crearSupabase();
    const controller = new PushController(new PushService({ client } as never, new ConfigService({})));
    await expect(controller.celular(usuario, 'h1', { token: 'corto' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.celular(usuario, 'h1', { token: 'con espacios en el token de prueba largo' })).rejects.toBeInstanceOf(BadRequestException);
    await controller.celular(usuario, 'h1', { token: 'a'.repeat(60) });
    const fila = llamadas.find((l) => l.op === 'upsert')?.args[0] as { tipo: string; endpoint: string };
    expect(fila.tipo).toBe('fcm');
    expect(fila.endpoint).toBe('a'.repeat(60));
  });

  it('con una cuenta de Firebase invalida deja los avisos de la app apagados', () => {
    const { client } = crearSupabase();
    const push = new PushService({ client } as never, new ConfigService({ FIREBASE_SERVICE_ACCOUNT: '{no es json' }));
    expect(push.fcmDisponible).toBe(false);
  });
});
