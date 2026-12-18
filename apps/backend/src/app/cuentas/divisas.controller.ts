import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import type { CompraDivisaDto, VentaDivisaDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { DivisasService } from './divisas.service';

import { validar } from '../common/validar';
import { compraDivisa, ventaDivisa, tasaDivisa, corregirTasa } from '../common/esquemas';
@Controller('divisas')
export class DivisasController {
  constructor(private readonly divisas: DivisasService) {}

  @Get()
  resumen(@HogarActual() hogarId: string) {
    return this.divisas.resumen(hogarId);
  }

  @Post('compras')
  async comprar(@HogarActual() hogarId: string, @Body(validar(compraDivisa)) dto: CompraDivisaDto) {
    await this.divisas.comprar(hogarId, dto);
    return this.divisas.resumen(hogarId);
  }

  @Post('ventas')
  async vender(@HogarActual() hogarId: string, @Body(validar(ventaDivisa)) dto: VentaDivisaDto) {
    const r = await this.divisas.vender(hogarId, dto);
    return { ...r, divisas: await this.divisas.resumen(hogarId) };
  }

  @Put('tasa/:moneda')
  async fijarTasa(@HogarActual() hogarId: string, @Param('moneda') moneda: string, @Body(validar(tasaDivisa)) dto: { valor: number }) {
    await this.divisas.fijarTasaHoy(hogarId, moneda, Number(dto?.valor));
    return this.divisas.resumen(hogarId);
  }

  @Delete('tasa/:moneda')
  async quitarTasa(@HogarActual() hogarId: string, @Param('moneda') moneda: string) {
    await this.divisas.quitarTasaHoy(hogarId, moneda);
    return this.divisas.resumen(hogarId);
  }

  @Patch('compras/:id')
  async corregirCompra(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(corregirTasa)) dto: { tasa: number }) {
    if (!dto || !(Number(dto.tasa) > 0)) throw new BadRequestException('tasa es requerida');
    await this.divisas.corregirTasaCompra(hogarId, id, Number(dto.tasa));
    return this.divisas.resumen(hogarId);
  }
}
