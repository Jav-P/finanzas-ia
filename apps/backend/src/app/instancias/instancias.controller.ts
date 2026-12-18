import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { opcionesSubida } from '../common/subida';
import type { EstadoInstancia, RegistrarPagoDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { InstanciasService } from './instancias.service';

@Controller('instancias')
export class InstanciasController {
  constructor(private readonly instancias: InstanciasService) {}

  @Get()
  findAll(
    @HogarActual() hogarId: string,
    @Query('usuarioId') usuarioId?: string,
    @Query('estado') estado?: EstadoInstancia,
    @Query('comprobantes') comprobantes?: string,
  ) {
    return this.instancias.findAll(hogarId, usuarioId, estado, comprobantes === '1');
  }

  @Get(':id')
  findOne(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.instancias.findOne(hogarId, id);
  }

  @Post(':id/pago')
  @UseInterceptors(FileInterceptor('comprobante', opcionesSubida))
  registrarPago(
    @HogarActual() hogarId: string,
    @Param('id') id: string,
    @Body() dto: RegistrarPagoDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!dto.usuarioPagoId || !dto.fechaPago || !dto.montoPagado) {
      throw new BadRequestException('usuarioPagoId, fechaPago y montoPagado son requeridos');
    }
    // Llega por multipart, asi que los numeros son texto: sin convertirlo,
    // sumar el monto a lo ya pagado concatena en vez de sumar.
    const montoPagado = Number(dto.montoPagado);
    if (!Number.isFinite(montoPagado) || montoPagado <= 0) {
      throw new BadRequestException('montoPagado debe ser un número mayor a cero');
    }
    return this.instancias.registrarPago(hogarId, id, { ...dto, montoPagado }, file);
  }

  @Delete(':id/pago/:pagoId')
  revertirPago(@HogarActual() hogarId: string, @Param('id') id: string, @Param('pagoId') pagoId: string) {
    return this.instancias.revertirPago(hogarId, id, pagoId);
  }
}
