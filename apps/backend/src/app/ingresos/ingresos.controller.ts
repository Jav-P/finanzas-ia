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
import type { CreateIngresoDto, UpdateIngresoDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { IngresosService } from './ingresos.service';

import { validar } from '../common/validar';
import { crearIngreso, editarIngreso } from '../common/esquemas';
@Controller('ingresos')
export class IngresosController {
  constructor(private readonly ingresos: IngresosService) {}

  @Get()
  findAll(@HogarActual() hogarId: string) {
    return this.ingresos.findByHogar(hogarId);
  }

  @Post()
  create(@HogarActual() hogarId: string, @Body(validar(crearIngreso)) dto: CreateIngresoDto) {
    if (!dto.usuarioId || !dto.descripcion || !dto.monto || !dto.periodicidad || !dto.fechaInicio) {
      throw new BadRequestException(
        'usuarioId, descripcion, monto, periodicidad y fechaInicio son requeridos',
      );
    }
    return this.ingresos.create(hogarId, dto);
  }

  @Patch(':id')
  update(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(editarIngreso)) dto: UpdateIngresoDto) {
    return this.ingresos.update(hogarId, id, dto);
  }

  @Delete(':id')
  remove(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.ingresos.remove(hogarId, id);
  }
}
