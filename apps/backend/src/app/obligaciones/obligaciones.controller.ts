import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import type {
  ActualizarSaldoCreditoDto,
  CreateObligacionDto,
  UpdateObligacionDto,
} from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { ObligacionesService } from './obligaciones.service';

import { validar } from '../common/validar';
import { crearObligacion, editarObligacion, saldoCredito } from '../common/esquemas';
@Controller('obligaciones')
export class ObligacionesController {
  constructor(private readonly obligaciones: ObligacionesService) {}

  @Post()
  create(@HogarActual() hogarId: string, @Body(validar(crearObligacion)) dto: CreateObligacionDto) {
    if (!dto.categoriaId || !dto.descripcion || !dto.monto || !dto.recurrencia || !dto.fechaInicio) {
      throw new BadRequestException(
        'categoriaId, descripcion, monto, recurrencia y fechaInicio son requeridos',
      );
    }
    return this.obligaciones.create(hogarId, dto);
  }

  // Trigger manual del generador de instancias (mensual/diaria), solo
  // para el hogar de quien llama. El de todos los hogares corre por cron.
  @Post('generar-instancias')
  generarInstancias(@HogarActual() hogarId: string) {
    return this.obligaciones.generarPendientes(hogarId);
  }

  @Get('creditos')
  listCreditos(@HogarActual() hogarId: string) {
    return this.obligaciones.listCreditos(hogarId);
  }

  @Get(':id')
  findOne(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.obligaciones.findOne(hogarId, id);
  }

  @Patch(':id')
  update(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(editarObligacion)) dto: UpdateObligacionDto) {
    return this.obligaciones.update(hogarId, id, dto);
  }

  @Patch(':id/desactivar')
  desactivar(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.obligaciones.desactivar(hogarId, id);
  }

  @Patch(':id/saldo')
  actualizarSaldo(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(saldoCredito)) dto: ActualizarSaldoCreditoDto) {
    if (dto.saldoPendiente == null) {
      throw new BadRequestException('saldoPendiente es requerido');
    }
    return this.obligaciones.actualizarSaldo(hogarId, id, dto.saldoPendiente);
  }

  @Delete(':id')
  remove(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.obligaciones.remove(hogarId, id);
  }
}
