import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfirmarDetectadoDto, DetectadoEntradaDto, GastoConItems, MovimientoDetectado } from '@finanzas-ia/shared-types';
import { throwIfError } from '../common/throw-if-error';
import { GastosService } from '../gastos/gastos.service';
import { SupabaseService } from '../supabase/supabase.service';

// Dos avisos del mismo cobro (por ejemplo la app del banco y el SMS) llegan casi a la vez.
const VENTANA_DUPLICADO_MS = 3 * 60 * 1000;
const MAX_ANTIGUEDAD_MS = 14 * 24 * 60 * 60 * 1000;

// Fecha calendario en Colombia (UTC-5) de un instante.
export function fechaColombia(instante: Date): string {
  return new Date(instante.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function aMovimiento(f: any): MovimientoDetectado {
  return {
    id: f.id,
    monto: Number(f.monto),
    moneda: f.moneda,
    comercio: f.comercio ?? null,
    ultimos4: f.ultimos4 ?? null,
    cuentaId: f.cuenta_id ?? null,
    banco: f.banco ?? null,
    ocurridoEn: f.ocurrido_en,
  };
}

@Injectable()
export class DetectadosService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly gastos: GastosService,
  ) {}

  // Guarda los movimientos nuevos; devuelve cuantos entraron. Reenviar el mismo aviso no duplica.
  async registrar(hogarId: string, usuarioId: string, items: DetectadoEntradaDto[]): Promise<{ nuevos: number }> {
    if (!items.length) return { nuevos: 0 };
    const db = this.supabase.client;

    const { data: cuentas, error: errCuentas } = await db
      .from('cuentas')
      .select('id, ultimos4')
      .eq('hogar_id', hogarId)
      .not('ultimos4', 'is', null);
    throwIfError(errCuentas);
    const porDigitos = new Map<string, string[]>();
    for (const c of cuentas ?? []) porDigitos.set(c.ultimos4, [...(porDigitos.get(c.ultimos4) ?? []), c.id]);

    let nuevos = 0;
    const ahora = Date.now();
    for (const it of items) {
      const instante = new Date(it.ocurridoEn);
      if (Number.isNaN(instante.getTime())) throw new BadRequestException('ocurridoEn no es una fecha válida');
      // Una fecha lejana o futura indica un reloj mal puesto o un aviso viejo: se ignora.
      if (instante.getTime() > ahora + 10 * 60 * 1000 || ahora - instante.getTime() > MAX_ANTIGUEDAD_MS) continue;

      // Mismo cobro ya registrado por otro aviso (otra app o SMS).
      const desde = new Date(instante.getTime() - VENTANA_DUPLICADO_MS).toISOString();
      const hasta = new Date(instante.getTime() + VENTANA_DUPLICADO_MS).toISOString();
      let repetido = db
        .from('movimientos_detectados')
        .select('id')
        .eq('hogar_id', hogarId)
        .eq('monto', it.monto)
        .gte('ocurrido_en', desde)
        .lte('ocurrido_en', hasta)
        .neq('estado', 'descartado')
        .limit(1);
      if (it.ultimos4) repetido = repetido.eq('ultimos4', it.ultimos4);
      const { data: previos, error: errPrevios } = await repetido;
      throwIfError(errPrevios);
      if (previos?.length) continue;

      const cuentasPosibles = it.ultimos4 ? (porDigitos.get(it.ultimos4) ?? []) : [];
      const { data, error } = await db
        .from('movimientos_detectados')
        .upsert(
          {
            hogar_id: hogarId,
            usuario_id: usuarioId,
            monto: it.monto,
            moneda: it.moneda ?? 'COP',
            comercio: it.comercio?.trim() || null,
            ultimos4: it.ultimos4 ?? null,
            cuenta_id: cuentasPosibles.length === 1 ? cuentasPosibles[0] : null,
            banco: it.banco?.trim() || null,
            ocurrido_en: instante.toISOString(),
            id_origen: it.idOrigen,
          },
          { onConflict: 'hogar_id,id_origen', ignoreDuplicates: true },
        )
        .select('id');
      throwIfError(error);
      if (data?.length) nuevos++;
    }
    return { nuevos };
  }

  async pendientes(hogarId: string): Promise<MovimientoDetectado[]> {
    const { data, error } = await this.supabase.client
      .from('movimientos_detectados')
      .select('*')
      .eq('hogar_id', hogarId)
      .eq('estado', 'pendiente')
      .order('ocurrido_en', { ascending: false })
      .limit(100);
    throwIfError(error);
    return (data ?? []).map(aMovimiento);
  }

  // Convierte el movimiento en un gasto. Primero lo "reserva" (pendiente -> confirmado) para que
  // dos personas tocando a la vez no creen el gasto dos veces; si falla, lo deja como estaba.
  async confirmar(hogarId: string, usuarioId: string, id: string, dto: ConfirmarDetectadoDto): Promise<GastoConItems> {
    const db = this.supabase.client;
    const { data: reservado, error } = await db
      .from('movimientos_detectados')
      .update({ estado: 'confirmado' })
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .eq('estado', 'pendiente')
      .select('*');
    throwIfError(error);
    const fila = reservado?.[0];
    if (!fila) throw new NotFoundException('Este movimiento ya fue revisado o no existe');
    if (fila.moneda !== 'COP') {
      await db.from('movimientos_detectados').update({ estado: 'pendiente' }).eq('id', id);
      throw new BadRequestException('Por ahora solo se pueden confirmar movimientos en pesos (COP)');
    }

    try {
      const gasto = await this.gastos.create(hogarId, {
        usuarioId,
        categoriaId: dto.categoriaId,
        cuentaId: dto.cuentaId !== undefined ? dto.cuentaId : fila.cuenta_id,
        descripcion: dto.descripcion?.trim() || fila.comercio || 'Compra con tarjeta',
        montoTotal: Number(fila.monto),
        fecha: dto.fecha ?? fechaColombia(new Date(fila.ocurrido_en)),
      });
      await db.from('movimientos_detectados').update({ gasto_id: gasto.id }).eq('id', id);
      return gasto;
    } catch (e) {
      await db.from('movimientos_detectados').update({ estado: 'pendiente' }).eq('id', id);
      throw e;
    }
  }

  async descartar(hogarId: string, id: string): Promise<{ ok: true }> {
    const { data, error } = await this.supabase.client
      .from('movimientos_detectados')
      .update({ estado: 'descartado' })
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .eq('estado', 'pendiente')
      .select('id');
    throwIfError(error);
    if (!data?.length) throw new NotFoundException('Este movimiento ya fue revisado o no existe');
    return { ok: true };
  }
}
