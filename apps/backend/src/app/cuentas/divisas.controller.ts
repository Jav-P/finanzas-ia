import { Body, Controller, Get, Post } from '@nestjs/common';
import type { CompraDivisaDto, VentaDivisaDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { DivisasService } from './divisas.service';

@Controller('divisas')
export class DivisasController {
  constructor(private readonly divisas: DivisasService) {}

  @Get()
  resumen(@HogarActual() hogarId: string) {
    return this.divisas.resumen(hogarId);
  }

  @Post('compras')
  async comprar(@HogarActual() hogarId: string, @Body() dto: CompraDivisaDto) {
    await this.divisas.comprar(hogarId, dto);
    return this.divisas.resumen(hogarId);
  }

  @Post('ventas')
  async vender(@HogarActual() hogarId: string, @Body() dto: VentaDivisaDto) {
    const r = await this.divisas.vender(hogarId, dto);
    return { ...r, divisas: await this.divisas.resumen(hogarId) };
  }
}
