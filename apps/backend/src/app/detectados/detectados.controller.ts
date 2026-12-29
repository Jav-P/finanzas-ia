import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { ConfirmarDetectadoDto, DetectadoEntradaDto } from '@finanzas-ia/shared-types';
import type { RequestUsuario } from '../auth/auth.guard';
import { HogarActual, UsuarioActual } from '../auth/usuario-actual.decorator';
import { confirmarDetectado, detectadosLote } from '../common/esquemas';
import { validar } from '../common/validar';
import { DetectadosService } from './detectados.service';

// Gastos leidos de las notificaciones del banco: llegan "por confirmar".
@Controller('detectados')
export class DetectadosController {
  constructor(private readonly detectados: DetectadosService) {}

  @Get()
  pendientes(@HogarActual() hogarId: string) {
    return this.detectados.pendientes(hogarId);
  }

  @Post()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  registrar(
    @HogarActual() hogarId: string,
    @UsuarioActual() usuario: RequestUsuario,
    @Body(validar(detectadosLote)) body: { items: DetectadoEntradaDto[] },
  ) {
    return this.detectados.registrar(hogarId, usuario.id, body.items);
  }

  @Post(':id/confirmar')
  confirmar(
    @HogarActual() hogarId: string,
    @UsuarioActual() usuario: RequestUsuario,
    @Param('id') id: string,
    @Body(validar(confirmarDetectado)) dto: ConfirmarDetectadoDto,
  ) {
    return this.detectados.confirmar(hogarId, usuario.id, id, dto);
  }

  @Post(':id/descartar')
  descartar(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.detectados.descartar(hogarId, id);
  }
}
