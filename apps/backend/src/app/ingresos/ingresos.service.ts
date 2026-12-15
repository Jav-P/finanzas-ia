import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateIngresoDto, Ingreso, UpdateIngresoDto } from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { toIngreso } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';
import { asegurarDelHogar } from '../common/pertenencia';

@Injectable()
export class IngresosService {
  constructor(private readonly supabase: SupabaseService) {}

  async findByHogar(hogarId: string): Promise<Ingreso[]> {
    const { data, error } = await this.supabase.client
      .from('ingresos')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('created_at');

    throwIfError(error);
    return (data ?? []).map(toIngreso);
  }

  async create(hogarId: string, dto: CreateIngresoDto): Promise<Ingreso> {
    await asegurarDelHogar(this.supabase.client, hogarId, { usuarios: [dto.usuarioId], terceros_fondos: [dto.fondoTerceroId] });
    const { data, error } = await this.supabase.client
      .from('ingresos')
      .insert({
        fondo_tercero_id: dto.fondoTerceroId ?? null,
        hogar_id: hogarId,
        usuario_id: dto.usuarioId,
        descripcion: dto.descripcion,
        monto: dto.monto,
        periodicidad: dto.periodicidad,
        dia_pago: dto.diaPago ?? null,
        fecha_inicio: dto.fechaInicio,
      })
      .select()
      .single();

    throwIfError(error);
    return toIngreso(data);
  }

  async update(hogarId: string, id: string, dto: UpdateIngresoDto): Promise<Ingreso> {
    await asegurarDelHogar(this.supabase.client, hogarId, { usuarios: [dto.usuarioId], terceros_fondos: [dto.fondoTerceroId] });
    const patch: Record<string, unknown> = {};
    if (dto.fondoTerceroId !== undefined) patch['fondo_tercero_id'] = dto.fondoTerceroId;
    if (dto.usuarioId !== undefined) patch['usuario_id'] = dto.usuarioId;
    if (dto.descripcion !== undefined) patch['descripcion'] = dto.descripcion;
    if (dto.monto !== undefined) patch['monto'] = dto.monto;
    if (dto.periodicidad !== undefined) patch['periodicidad'] = dto.periodicidad;
    if (dto.diaPago !== undefined) patch['dia_pago'] = dto.diaPago;
    if (dto.fechaInicio !== undefined) patch['fecha_inicio'] = dto.fechaInicio;

    const { data, error } = await this.supabase.client
      .from('ingresos')
      .update(patch)
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Ingreso no encontrado');
    return toIngreso(data);
  }

  async remove(hogarId: string, id: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('ingresos')
      .delete()
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select('id')
      .maybeSingle();
    throwIfError(error);
    if (!data) throw new NotFoundException('Ingreso no encontrado');
  }
}
