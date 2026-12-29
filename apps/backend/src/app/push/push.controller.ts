import { BadRequestException, Body, Controller, Delete, Get, Post } from '@nestjs/common';
import { HogarActual, UsuarioActual } from '../auth/usuario-actual.decorator';
import type { RequestUsuario } from '../auth/auth.guard';
import { PushService, SuscripcionNavegador } from './push.service';

@Controller('push')
export class PushController {
  constructor(private readonly push: PushService) {}

  // Estado para la pantalla de avisos: si el servidor puede enviar, la
  // clave que necesita el navegador para suscribirse y si esta persona
  // ya tiene algun celular activado.
  @Get('estado')
  async estado(@UsuarioActual() usuario: RequestUsuario) {
    return {
      disponible: this.push.clavePublica != null,
      clavePublica: this.push.clavePublica,
      celularDisponible: this.push.fcmDisponible,
      activado: await this.push.tieneSuscripcion(usuario.id),
    };
  }

  @Post('suscribir')
  async suscribir(
    @UsuarioActual() usuario: RequestUsuario,
    @HogarActual() hogarId: string,
    @Body() body: SuscripcionNavegador,
  ) {
    if (!body?.endpoint || !body.keys?.p256dh || !body.keys?.auth || !/^https:\/\//.test(body.endpoint)) {
      throw new BadRequestException('Suscripcion invalida');
    }
    await this.push.suscribir(usuario.id, hogarId, body);
    return { ok: true };
  }

  // App de Android: registra el token de Firebase de este celular.
  @Post('celular')
  async celular(
    @UsuarioActual() usuario: RequestUsuario,
    @HogarActual() hogarId: string,
    @Body() body: { token?: string },
  ) {
    const token = body?.token;
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || /\s/.test(token)) {
      throw new BadRequestException('Token invalido');
    }
    await this.push.suscribirCelular(usuario.id, hogarId, token);
    return { ok: true };
  }

  @Delete('suscribir')
  async desuscribir(@UsuarioActual() usuario: RequestUsuario, @Body() body: { endpoint?: string }) {
    if (!body?.endpoint) throw new BadRequestException('Falta el endpoint');
    await this.push.desuscribir(usuario.id, body.endpoint);
    return { ok: true };
  }

  @Post('probar')
  async probar(@UsuarioActual() usuario: RequestUsuario) {
    const resultados = await this.push.enviarAUsuario(usuario.id, {
      titulo: 'Avisos activados',
      cuerpo: 'Así te llegarán los vencimientos y pagos de tu hogar.',
      url: '/',
      tag: 'prueba',
    });
    // Se devuelve el detalle para que la app pueda explicar por que no llego un aviso.
    return { ok: resultados.some((r) => r.estado === 'enviado'), resultados };
  }
}
