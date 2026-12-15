import { BadRequestException, Injectable } from '@nestjs/common';
import type { CompraDivisaDto, DivisaLote, DivisaResumen, Divisas, VentaDivisaDto } from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { throwIfError } from '../common/throw-if-error';
import { hoyColombia } from '../common/period';
import { MovimientosService } from './movimientos.service';
import { TasasCambioService } from './tasas-cambio.service';
import { venderFifo } from './divisas';

const MONEDAS = ['USD', 'EUR'];
const redondear = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class DivisasService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly tasas: TasasCambioService,
    private readonly movimientos: MovimientosService,
  ) {}

  async resumen(hogarId: string): Promise<Divisas> {
    const { tasas, manuales } = await this.tasasVigentes(hogarId);
    const { data: compras, error } = await this.supabase.client
      .from('divisa_compras')
      .select('*')
      .eq('hogar_id', hogarId)
      .gt('restante', 0)
      .order('fecha')
      .order('created_at');
    throwIfError(error);
    const { data: ventas, error: errorVentas } = await this.supabase.client
      .from('divisa_ventas')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('fecha', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(50);
    throwIfError(errorVentas);

    const lotes: DivisaLote[] = (compras ?? []).map((c: any) => {
      const restante = Number(c.restante);
      const tasa = c.tasa != null ? Number(c.tasa) : null;
      const tasaActual = tasas[c.moneda as 'USD' | 'EUR'] || 0;
      return {
        id: c.id,
        moneda: c.moneda,
        cantidad: Number(c.cantidad),
        restante,
        tasa,
        fecha: c.fecha,
        valorActual: redondear(restante * tasaActual),
        pagado: tasa != null ? redondear(restante * tasa) : 0,
        resultado: tasa != null ? redondear(restante * (tasaActual - tasa)) : 0,
      };
    });

    const resumen: DivisaResumen[] = (['USD', 'EUR'] as const).map((moneda) => {
      const propios = lotes.filter((l) => l.moneda === moneda);
      const sumar = (f: (l: DivisaLote) => number) => redondear(propios.reduce((s, l) => s + f(l), 0));
      return {
        moneda,
        tasaActual: tasas[moneda],
        tasaManual: manuales[moneda],
        cantidad: sumar((l) => l.restante),
        cantidadSinTasa: sumar((l) => (l.tasa == null ? l.restante : 0)),
        pagado: sumar((l) => l.pagado),
        valorActual: sumar((l) => l.valorActual),
        resultado: sumar((l) => l.resultado),
      };
    });

    const listaVentas = (ventas ?? []).map((v: any) => ({
      id: v.id,
      moneda: v.moneda,
      cantidad: Number(v.cantidad),
      tasa: Number(v.tasa),
      fecha: v.fecha,
      resultado: Number(v.resultado),
    }));
    return {
      resumen,
      lotes,
      ventas: listaVentas,
      resultadoRealizado: redondear(listaVentas.reduce((s, v) => s + v.resultado, 0)),
    };
  }

  private validar(dto: { moneda: string; cantidad: number; tasa?: number | null; fecha: string }, tasaOpcional = false) {
    if (!MONEDAS.includes(dto.moneda)) throw new BadRequestException('Moneda no valida');
    if (!(dto.cantidad > 0)) throw new BadRequestException('La cantidad debe ser mayor a 0');
    if (dto.tasa == null && tasaOpcional) {
      // se permite: no se recuerda la tasa de compra
    } else if (!(Number(dto.tasa) > 0)) {
      throw new BadRequestException('La tasa debe ser mayor a 0');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.fecha ?? '')) throw new BadRequestException('Fecha no valida');
  }

  // Comprueba que la cuenta es del hogar y esta en la moneda esperada.
  private async cuentaEn(hogarId: string, id: string | null | undefined, moneda: string): Promise<string | null> {
    if (!id) return null;
    const { data, error } = await this.supabase.client
      .from('cuentas')
      .select('moneda')
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(error);
    if (!data || data.moneda !== moneda) {
      throw new BadRequestException(`La cuenta elegida debe estar en ${moneda}`);
    }
    return id;
  }

  async comprar(hogarId: string, dto: CompraDivisaDto): Promise<void> {
    const tasa = dto.tasa ? Number(dto.tasa) : null;
    this.validar({ ...dto, tasa }, true);
    const origen = await this.cuentaEn(hogarId, dto.cuentaOrigenId, 'COP');
    const destino = await this.cuentaEn(hogarId, dto.cuentaDestinoId, dto.moneda);
    if ((origen || destino) && !tasa) {
      throw new BadRequestException('Para mover saldos entre cuentas necesitas indicar la TRM');
    }

    const { error } = await this.supabase.client.from('divisa_compras').insert({
      hogar_id: hogarId,
      moneda: dto.moneda,
      cantidad: dto.cantidad,
      restante: dto.cantidad,
      tasa,
      fecha: dto.fecha,
    });
    throwIfError(error);

    if (origen && destino && tasa) {
      await this.movimientos.transferir(hogarId, {
        cuentaOrigenId: origen,
        cuentaDestinoId: destino,
        monto: redondear(dto.cantidad * (tasa as number)),
        montoDestino: dto.cantidad,
        fecha: dto.fecha,
        descripcion: `Compra de ${dto.cantidad} ${dto.moneda}`,
      });
    }
  }

  async vender(hogarId: string, dto: VentaDivisaDto): Promise<{ resultado: number }> {
    this.validar(dto);
    const origen = await this.cuentaEn(hogarId, dto.cuentaOrigenId, dto.moneda);
    const destino = await this.cuentaEn(hogarId, dto.cuentaDestinoId, 'COP');

    const { data, error } = await this.supabase.client
      .from('divisa_compras')
      .select('id, restante, tasa')
      .eq('hogar_id', hogarId)
      .eq('moneda', dto.moneda)
      .gt('restante', 0)
      .order('fecha')
      .order('created_at');
    throwIfError(error);

    let fifo;
    try {
      fifo = venderFifo(
        (data ?? []).map((l: any) => ({ id: l.id, restante: Number(l.restante), tasa: l.tasa != null ? Number(l.tasa) : null })),
        dto.cantidad,
        dto.tasa,
      );
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }

    for (const c of fifo.consumos) {
      const { error: errorLote } = await this.supabase.client
        .from('divisa_compras')
        .update({ restante: c.restante })
        .eq('id', c.id)
        .eq('hogar_id', hogarId);
      throwIfError(errorLote);
    }
    const { error: errorVenta } = await this.supabase.client.from('divisa_ventas').insert({
      hogar_id: hogarId,
      moneda: dto.moneda,
      cantidad: dto.cantidad,
      tasa: dto.tasa,
      fecha: dto.fecha,
      resultado: fifo.resultado,
    });
    throwIfError(errorVenta);

    if (origen && destino) {
      await this.movimientos.transferir(hogarId, {
        cuentaOrigenId: origen,
        cuentaDestinoId: destino,
        monto: dto.cantidad,
        montoDestino: redondear(dto.cantidad * dto.tasa),
        fecha: dto.fecha,
        descripcion: `Venta de ${dto.cantidad} ${dto.moneda}`,
      });
    }
    return { resultado: fifo.resultado };
  }

  // TRM de mercado, salvo que el hogar haya puesto la suya para hoy.
  private async tasasVigentes(hogarId: string) {
    const tasas = { ...(await this.tasas.ultimasTasas()) };
    const manuales = { USD: false, EUR: false };
    const { data, error } = await this.supabase.client
      .from('divisa_tasas_hogar')
      .select('moneda, valor_cop')
      .eq('hogar_id', hogarId)
      .eq('fecha', hoyColombia());
    throwIfError(error);
    for (const t of data ?? []) {
      const m = t.moneda as 'USD' | 'EUR';
      tasas[m] = Number(t.valor_cop);
      manuales[m] = true;
    }
    return { tasas, manuales };
  }

  async fijarTasaHoy(hogarId: string, moneda: string, valor: number): Promise<void> {
    if (!MONEDAS.includes(moneda) || !(valor > 0)) throw new BadRequestException('Moneda o valor no validos');
    const { error } = await this.supabase.client
      .from('divisa_tasas_hogar')
      .upsert({ hogar_id: hogarId, moneda, valor_cop: valor, fecha: hoyColombia() });
    throwIfError(error);
  }

  async quitarTasaHoy(hogarId: string, moneda: string): Promise<void> {
    const { error } = await this.supabase.client
      .from('divisa_tasas_hogar')
      .delete()
      .eq('hogar_id', hogarId)
      .eq('moneda', moneda);
    throwIfError(error);
  }

  // Para completar la TRM de una compra que se registro sin ella.
  async corregirTasaCompra(hogarId: string, id: string, tasa: number): Promise<void> {
    if (!(tasa > 0)) throw new BadRequestException('La tasa debe ser mayor a 0');
    const { error } = await this.supabase.client
      .from('divisa_compras')
      .update({ tasa })
      .eq('id', id)
      .eq('hogar_id', hogarId);
    throwIfError(error);
  }
}
