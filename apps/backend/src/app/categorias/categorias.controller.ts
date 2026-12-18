import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import type { CreateCategoriaDto, UpdateCategoriaDto } from '@finanzas-ia/shared-types';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { CategoriasService } from './categorias.service';

import { validar } from '../common/validar';
import { crearCategoria, editarCategoria } from '../common/esquemas';
@Controller('categorias')
export class CategoriasController {
  constructor(private readonly categorias: CategoriasService) {}

  @Get()
  findAll(@HogarActual() hogarId: string) {
    return this.categorias.findByHogar(hogarId);
  }

  @Post()
  create(@HogarActual() hogarId: string, @Body(validar(crearCategoria)) dto: CreateCategoriaDto) {
    if (!dto.nombre) {
      throw new BadRequestException('nombre es requerido');
    }
    return this.categorias.create(hogarId, dto);
  }

  @Patch(':id')
  update(@HogarActual() hogarId: string, @Param('id') id: string, @Body(validar(editarCategoria)) dto: UpdateCategoriaDto) {
    return this.categorias.update(hogarId, id, dto);
  }

  @Delete(':id')
  remove(@HogarActual() hogarId: string, @Param('id') id: string) {
    return this.categorias.remove(hogarId, id);
  }
}
