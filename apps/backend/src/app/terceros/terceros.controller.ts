import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import type { CreateFondoTerceroDto, CreateMovimientoTerceroDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { TercerosService } from './terceros.service';

import { validar } from '../common/validar';
import { crearFondoTercero, editarFondoTercero, movimientoTercero } from '../common/esquemas';
@Controller('terceros')
export class TercerosController {
  constructor(private readonly terceros: TercerosService) {}

  @Get()
  fondos(@HogarActual() hogarId: string) {
    return this.terceros.fondos(hogarId);
  }

  @Post()
  async crear(@HogarActual() hogarId: string, @Body(validar(crearFondoTercero)) dto: CreateFondoTerceroDto) {
    await this.terceros.crearFondo(hogarId, dto);
    return this.terceros.fondos(hogarId);
  }

  @Patch(':id')
  async editar(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(editarFondoTercero)) dto: Partial<CreateFondoTerceroDto>) {
    await this.terceros.editarFondo(hogarId, id, dto);
    return this.terceros.fondos(hogarId);
  }

  @Delete('movimientos/:id')
  async eliminarMovimiento(@HogarActual() hogarId: string, @Param('id') id: string) {
    await this.terceros.eliminarMovimiento(hogarId, id);
    return this.terceros.fondos(hogarId);
  }

  @Delete(':id')
  async eliminar(@HogarActual() hogarId: string, @Param('id') id: string) {
    await this.terceros.eliminarFondo(hogarId, id);
    return this.terceros.fondos(hogarId);
  }

  @Get(':id/movimientos')
  movimientos(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.terceros.movimientosDe(hogarId, id);
  }

  @Post(':id/movimientos')
  async registrar(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(movimientoTercero)) dto: CreateMovimientoTerceroDto) {
    await this.terceros.registrar(hogarId, id, dto);
    return this.terceros.fondos(hogarId);
  }
}
