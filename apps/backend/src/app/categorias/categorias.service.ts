import { Injectable, NotFoundException } from '@nestjs/common';
import type { Categoria, CreateCategoriaDto, UpdateCategoriaDto } from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { toCategoria } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';

@Injectable()
export class CategoriasService {
  constructor(private readonly supabase: SupabaseService) {}

  async findByHogar(hogarId: string): Promise<Categoria[]> {
    const { data, error } = await this.supabase.client
      .from('categorias')
      .select('*')
      .or(`hogar_id.is.null,hogar_id.eq.${hogarId}`)
      .order('nombre');

    throwIfError(error);
    return (data ?? []).map(toCategoria);
  }

  async create(hogarId: string, dto: CreateCategoriaDto): Promise<Categoria> {
    const { data, error } = await this.supabase.client
      .from('categorias')
      .insert({
        hogar_id: hogarId,
        nombre: dto.nombre,
        color: dto.color ?? null,
      })
      .select()
      .single();

    throwIfError(error);
    return toCategoria(data);
  }

  async update(hogarId: string, id: string, dto: UpdateCategoriaDto): Promise<Categoria> {
    const patch: Record<string, unknown> = {};
    if (dto.nombre !== undefined) patch['nombre'] = dto.nombre;
    if (dto.color !== undefined) patch['color'] = dto.color;

    const { data, error } = await this.supabase.client
      .from('categorias')
      .update(patch)
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Categoria no encontrada');
    return toCategoria(data);
  }

  async remove(hogarId: string, id: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('categorias')
      .delete()
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select('id')
      .maybeSingle();
    throwIfError(error);
    if (!data) throw new NotFoundException('Categoria no encontrada');
  }
}
