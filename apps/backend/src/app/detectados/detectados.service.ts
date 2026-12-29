import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { ConfirmarDetectadoDto, DetectadoEntradaDto, GastoConItems, Movimiento, MovimientoDetectado } from '@finanzas-ia/shared-types';
import { throwIfError } from '../common/throw-if-error';
import { MovimientosService } from '../cuentas/movimientos.service';
import { GastosService } from '../gastos/gastos.service';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';

// Dos avisos del mismo cobro (por ejemplo la app del banco y el SMS) llegan casi a la vez.
const VENTANA_DUPLICADO_MS = 3 * 60 * 1000;
const MAX_ANTIGUEDAD_MS = 14 * 24 * 60 * 60 * 1000;

// Fecha calendario en Colombia (UTC-5) de un instante.
export function fechaColombia(instante: Date): string {
  return new Date(instante.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Origen de un movimiento: la terminacion de la tarjeta, o el banco/remitente si el aviso no trae numeros.
export function claveOrigen(ultimos4: string | null | undefined, banco: string | null | undefined): string | null {
  if (ultimos4) return `d:${ultimos4}`;
  const b = banco?.trim().toLowerCase();
  return b ? `b:${b}` : null;
}

function aMovimiento(f: any): MovimientoDetectado {
  return {
    id: f.id,
    tipo: f.tipo === 'ingreso' ? 'ingreso' : 'gasto',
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
    private readonly movimientos: MovimientosService,
    private readonly push: PushService,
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

    // Cuentas que la persona ya relaciono con un origen: se asignan solas.
    const { data: vinculos, error: errVinculos } = await db.from('detectados_vinculos').select('clave, cuenta_id').eq('hogar_id', hogarId);
    throwIfError(errVinculos);
    const porClave = new Map<string, string>((vinculos ?? []).map((v: any) => [v.clave, v.cuenta_id]));

    let nuevos = 0;
    const ingresosNuevos: { id: string; monto: number; moneda: string; comercio: string | null }[] = [];
    const ahora = Date.now();
    for (const it of items) {
      const instante = new Date(it.ocurridoEn);
      if (Number.isNaN(instante.getTime())) throw new BadRequestException('ocurridoEn no es una fecha válida');
      // Una fecha lejana o futura indica un reloj mal puesto o un aviso viejo: se ignora.
      if (instante.getTime() > ahora + 10 * 60 * 1000 || ahora - instante.getTime() > MAX_ANTIGUEDAD_MS) continue;

      const tipo = it.tipo === 'ingreso' ? 'ingreso' : 'gasto';

      // Mismo cobro ya registrado por otro aviso (otra app o SMS).
      const desde = new Date(instante.getTime() - VENTANA_DUPLICADO_MS).toISOString();
      const hasta = new Date(instante.getTime() + VENTANA_DUPLICADO_MS).toISOString();
      let repetido = db
        .from('movimientos_detectados')
        .select('id')
        .eq('hogar_id', hogarId)
        .eq('tipo', tipo)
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
      const clave = claveOrigen(it.ultimos4, it.banco);
      const cuentaVinculada = clave ? porClave.get(clave) : undefined;
      const { data, error } = await db
        .from('movimientos_detectados')
        .upsert(
          {
            hogar_id: hogarId,
            usuario_id: usuarioId,
            tipo,
            monto: it.monto,
            moneda: it.moneda ?? 'COP',
            comercio: it.comercio?.trim() || null,
            ultimos4: it.ultimos4 ?? null,
            cuenta_id: cuentaVinculada ?? (cuentasPosibles.length === 1 ? cuentasPosibles[0] : null),
            banco: it.banco?.trim() || null,
            ocurrido_en: instante.toISOString(),
            id_origen: it.idOrigen,
          },
          { onConflict: 'hogar_id,id_origen', ignoreDuplicates: true },
        )
        .select('id');
      throwIfError(error);
      if (data?.length) {
        nuevos++;
        if (tipo === 'ingreso') ingresosNuevos.push({ id: data[0].id, monto: it.monto, moneda: it.moneda ?? 'COP', comercio: it.comercio?.trim() || null });
      }
    }
    await this.avisarIngresos(hogarId, ingresosNuevos);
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

  // Aviso al hogar: llego plata y hay que aceptarla. Un fallo del aviso nunca debe tumbar el registro.
  private async avisarIngresos(hogarId: string, ingresos: { id: string; monto: number; moneda: string; comercio: string | null }[]): Promise<void> {
    for (const i of ingresos) {
      const monto = i.monto.toLocaleString('es-CO');
      const cuanto = i.moneda === 'COP' ? `$${monto}` : `${monto} ${i.moneda}`;
      try {
        await this.push.enviarAHogar(hogarId, {
          titulo: 'Llegó un ingreso',
          cuerpo: `${cuanto}${i.comercio ? ' de ' + i.comercio : ''}. Toca para aceptarlo.`,
          url: '/por-confirmar',
          tag: `ingreso-${i.id}`,
        });
      } catch {
        // El movimiento ya quedo por confirmar; el aviso es solo un extra.
      }
    }
  }

  // Convierte el movimiento en un gasto o en un ingreso segun su tipo. Primero lo "reserva"
  // (pendiente -> confirmado) para que dos personas tocando a la vez no lo registren dos veces;
  // si falla, lo deja como estaba.
  async confirmar(hogarId: string, usuarioId: string, id: string, dto: ConfirmarDetectadoDto): Promise<GastoConItems | Movimiento> {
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
    const revertir = () => db.from('movimientos_detectados').update({ estado: 'pendiente' }).eq('id', id);

    if (fila.moneda !== 'COP') {
      await revertir();
      throw new BadRequestException('Por ahora solo se pueden confirmar movimientos en pesos (COP)');
    }

    try {
      if (fila.tipo === 'ingreso') return await this.confirmarIngreso(hogarId, id, fila, dto);
      if (!dto.categoriaId) throw new BadRequestException('Elige una categoría para registrar el gasto');
      const gasto = await this.gastos.create(hogarId, {
        usuarioId,
        categoriaId: dto.categoriaId,
        cuentaId: dto.cuentaId !== undefined ? dto.cuentaId : fila.cuenta_id,
        descripcion: dto.descripcion?.trim() || fila.comercio || 'Compra con tarjeta',
        montoTotal: Number(fila.monto),
        fecha: dto.fecha ?? fechaColombia(new Date(fila.ocurrido_en)),
      });
      await db.from('movimientos_detectados').update({ gasto_id: gasto.id }).eq('id', id);
      await this.recordarCuenta(hogarId, fila, dto.cuentaId !== undefined ? dto.cuentaId : fila.cuenta_id);
      return gasto;
    } catch (e) {
      await revertir();
      throw e;
    }
  }

  private async confirmarIngreso(hogarId: string, id: string, fila: any, dto: ConfirmarDetectadoDto): Promise<Movimiento> {
    const cuentaId = dto.cuentaId !== undefined ? dto.cuentaId : fila.cuenta_id;
    if (!cuentaId) throw new BadRequestException('Elige la cuenta donde llegó el ingreso');
    const fecha = dto.fecha ?? fechaColombia(new Date(fila.ocurrido_en));
    const monto = Number(fila.monto);

    if (dto.ingresoId || dto.periodo) {
      if (!dto.ingresoId || !dto.periodo) throw new BadRequestException('Indica el ingreso y el mes que estás confirmando');
      const mov = await this.movimientos.confirmarIngreso(hogarId, { ingresoId: dto.ingresoId, periodo: dto.periodo, cuentaId, monto, fecha });
      await this.recordarCuenta(hogarId, fila, cuentaId);
      return mov;
    }
    const descripcion = dto.descripcion?.trim() || (fila.comercio ? `Ingreso de ${fila.comercio}` : 'Ingreso');
    const mov = await this.movimientos.registrarIngresoSuelto(hogarId, cuentaId, monto, fecha, descripcion);
    await this.recordarCuenta(hogarId, fila, cuentaId);
    return mov;
  }

  // La cuenta elegida queda ligada a este origen: los proximos movimientos (y los que ya estan
  // esperando) llegan con la cuenta puesta. Es un extra: si falla no se deshace lo ya registrado.
  private async recordarCuenta(hogarId: string, fila: any, cuentaId: string | null | undefined): Promise<void> {
    const clave = claveOrigen(fila.ultimos4, fila.banco);
    if (!clave || !cuentaId) return;
    try {
      const db = this.supabase.client;
      await db.from('detectados_vinculos').upsert({ hogar_id: hogarId, clave, cuenta_id: cuentaId }, { onConflict: 'hogar_id,clave' });
      let pendientes = db.from('movimientos_detectados').update({ cuenta_id: cuentaId }).eq('hogar_id', hogarId).eq('estado', 'pendiente').is('cuenta_id', null);
      pendientes = fila.ultimos4 ? pendientes.eq('ultimos4', fila.ultimos4) : pendientes.is('ultimos4', null).eq('banco', fila.banco);
      await pendientes;
    } catch {
      // Se le volvera a preguntar la proxima vez.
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
