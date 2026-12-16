import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreateFondoTerceroDto,
  CreateMovimientoTerceroDto,
  FondoTercero,
  MovimientoTercero,
} from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { throwIfError } from '../common/throw-if-error';
import { hoyColombia } from '../common/period';
import { asegurarDelHogar } from '../common/pertenencia';
import { MovimientosService } from '../cuentas/movimientos.service';

const toMovimiento = (r: any): MovimientoTercero => ({
  id: r.id,
  fondoId: r.fondo_id,
  tipo: r.tipo,
  monto: Number(r.monto),
  fecha: r.fecha,
  descripcion: r.descripcion,
  cuentaId: r.cuenta_id,
});

@Injectable()
export class TercerosService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly movimientos: MovimientosService,
  ) {}

  async fondos(hogarId: string): Promise<FondoTercero[]> {
    const { data: fondos, error } = await this.supabase.client
      .from('terceros_fondos')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('created_at');
    throwIfError(error);
    const { data: movs, error: errorMovs } = await this.supabase.client
      .from('terceros_movimientos')
      .select('fondo_id, tipo, monto, fecha')
      .eq('hogar_id', hogarId);
    throwIfError(errorMovs);

    const mes = hoyColombia().slice(0, 7);
    return (fondos ?? []).map((f: any) => {
      const propios = (movs ?? []).filter((m: any) => m.fondo_id === f.id);
      const saldo = propios.reduce((s: number, m: any) => s + (m.tipo === 'entrada' ? 1 : -1) * Number(m.monto), 0);
      const entradasMes = propios
        .filter((m: any) => m.tipo === 'entrada' && String(m.fecha).startsWith(mes))
        .reduce((s: number, m: any) => s + Number(m.monto), 0);
      const monto = f.monto_esperado != null ? Number(f.monto_esperado) : null;
      return {
        id: f.id,
        nombre: f.nombre,
        montoEsperado: monto,
        diaPago: f.dia_pago,
        activo: f.activo,
        saldo,
        entradasMes,
        pendienteMes: f.activo && monto != null && entradasMes === 0,
      };
    });
  }

  async crearFondo(hogarId: string, dto: CreateFondoTerceroDto): Promise<void> {
    const nombre = dto.nombre?.trim();
    if (!nombre) throw new BadRequestException('El nombre es requerido');
    if (dto.montoEsperado != null && !(dto.montoEsperado > 0)) throw new BadRequestException('Monto no valido');
    const { error } = await this.supabase.client.from('terceros_fondos').insert({
      hogar_id: hogarId,
      nombre: nombre.slice(0, 80),
      monto_esperado: dto.montoEsperado ?? null,
      dia_pago: dto.diaPago ?? null,
    });
    throwIfError(error);
  }

  async editarFondo(hogarId: string, id: string, dto: Partial<CreateFondoTerceroDto>): Promise<void> {
    await this.buscarFondo(hogarId, id);
    const patch: Record<string, unknown> = {};
    if (dto.nombre !== undefined) {
      const nombre = dto.nombre.trim();
      if (!nombre) throw new BadRequestException('El nombre no puede quedar vacio');
      patch['nombre'] = nombre.slice(0, 80);
    }
    if (dto.montoEsperado !== undefined) {
      if (dto.montoEsperado != null && !(dto.montoEsperado > 0)) throw new BadRequestException('Monto no valido');
      patch['monto_esperado'] = dto.montoEsperado;
    }
    if (dto.diaPago !== undefined) patch['dia_pago'] = dto.diaPago;
    if (!Object.keys(patch).length) return;
    const { error } = await this.supabase.client.from('terceros_fondos').update(patch).eq('id', id).eq('hogar_id', hogarId);
    throwIfError(error);
  }

  async eliminarFondo(hogarId: string, id: string): Promise<void> {
    await this.buscarFondo(hogarId, id);
    // Los movimientos de cuenta quedan: el saldo real de la cuenta no cambia por borrar el libro.
    const { error } = await this.supabase.client.from('terceros_fondos').delete().eq('id', id).eq('hogar_id', hogarId);
    throwIfError(error);
  }

  async movimientosDe(hogarId: string, fondoId: string): Promise<MovimientoTercero[]> {
    await this.buscarFondo(hogarId, fondoId);
    const { data, error } = await this.supabase.client
      .from('terceros_movimientos')
      .select('*')
      .eq('fondo_id', fondoId)
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100);
    throwIfError(error);
    return (data ?? []).map(toMovimiento);
  }

  async registrar(hogarId: string, fondoId: string, dto: CreateMovimientoTerceroDto): Promise<void> {
    const fondo = await this.buscarFondo(hogarId, fondoId);
    if (!['entrada', 'salida'].includes(dto.tipo)) throw new BadRequestException('Tipo no valido');
    if (!(Number(dto.monto) > 0)) throw new BadRequestException('El monto debe ser mayor a 0');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.fecha ?? '')) throw new BadRequestException('Fecha no valida');
    await asegurarDelHogar(this.supabase.client, hogarId, { cuentas: [dto.cuentaId] });

    const descripcion = (dto.descripcion?.trim() || (dto.tipo === 'entrada' ? 'Entrada' : 'Salida')).slice(0, 120);
    let movimientoId: string | null = null;
    if (dto.cuentaId) {
      movimientoId = await this.movimientos.registrarDeTercero({
        hogarId,
        cuentaId: dto.cuentaId,
        entrada: dto.tipo === 'entrada',
        monto: Number(dto.monto),
        fecha: dto.fecha,
        descripcion: `${descripcion} (dinero de terceros: ${fondo.nombre})`,
      });
    }

    const { error } = await this.supabase.client.from('terceros_movimientos').insert({
      hogar_id: hogarId,
      fondo_id: fondoId,
      tipo: dto.tipo,
      monto: Number(dto.monto),
      fecha: dto.fecha,
      descripcion,
      cuenta_id: dto.cuentaId ?? null,
      movimiento_id: movimientoId,
    });
    if (error && movimientoId) await this.movimientos.eliminarMovimientoDeTercero(movimientoId);
    throwIfError(error);
  }

  async eliminarMovimiento(hogarId: string, id: string): Promise<void> {
    const { data, error } = await this.supabase.client
      .from('terceros_movimientos')
      .select('id, movimiento_id')
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(error);
    if (!data) throw new NotFoundException('Movimiento no encontrado');
    if (data.movimiento_id) await this.movimientos.eliminarMovimientoDeTercero(data.movimiento_id);
    const { error: errorBorrar } = await this.supabase.client.from('terceros_movimientos').delete().eq('id', id);
    throwIfError(errorBorrar);
  }

  private async buscarFondo(hogarId: string, id: string): Promise<{ id: string; nombre: string }> {
    const { data, error } = await this.supabase.client
      .from('terceros_fondos')
      .select('id, nombre')
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(error);
    if (!data) throw new NotFoundException('Ese fondo no existe');
    return data;
  }
}
