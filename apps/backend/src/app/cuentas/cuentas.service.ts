import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateCuentaDto, Cuenta, Patrimonio, PatrimonioMes, UpdateCuentaDto } from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { toCuenta } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';
import { hoyColombia } from '../common/period';
import { TasasCambioService } from './tasas-cambio.service';

const TIPOS_DISPONIBLES = ['efectivo', 'ahorros', 'bolsillo'];

@Injectable()
export class CuentasService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly tasasCambio: TasasCambioService,
  ) {}

  async findByHogar(hogarId: string): Promise<Cuenta[]> {
    const { data, error } = await this.supabase.client
      .from('cuentas')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('created_at');

    throwIfError(error);
    return (data ?? []).map(toCuenta);
  }

  async create(hogarId: string, dto: CreateCuentaDto): Promise<Cuenta> {
    const esBolsillo = dto.tipo === 'bolsillo';
    if (esBolsillo) {
      const { data: padre, error } = await this.supabase.client
        .from('cuentas')
        .select('tipo')
        .eq('id', dto.cuentaPadreId ?? '')
        .eq('hogar_id', hogarId)
        .maybeSingle();
      throwIfError(error);
      if (!padre || padre.tipo !== 'ahorros') {
        throw new BadRequestException('Un bolsillo debe pertenecer a una de tus cuentas de ahorros');
      }
    }

    const { data, error } = await this.supabase.client
      .from('cuentas')
      .insert({
        hogar_id: hogarId,
        nombre: dto.nombre,
        tipo: dto.tipo,
        cuenta_padre_id: esBolsillo ? dto.cuentaPadreId : null,
        saldo: dto.saldo ?? 0,
        moneda: dto.moneda ?? 'COP',
        banco: dto.banco?.trim().slice(0, 40) || null,
        ultimos4: dto.ultimos4 || null,
        cupo_total: dto.cupoTotal ?? null,
        dia_corte: dto.diaCorte ?? null,
        dia_pago: dto.diaPago ?? null,
      })
      .select()
      .single();

    throwIfError(error);
    return toCuenta(data);
  }

  async update(hogarId: string, id: string, dto: UpdateCuentaDto): Promise<Cuenta> {
    const patch: Record<string, unknown> = {};
    if (dto.nombre !== undefined) patch['nombre'] = dto.nombre;
    if (dto.banco !== undefined) patch['banco'] = dto.banco?.trim().slice(0, 40) || null;
    if (dto.ultimos4 !== undefined) patch['ultimos4'] = dto.ultimos4 || null;
    if (dto.saldo !== undefined) {
      patch['saldo'] = dto.saldo;
      patch['saldo_actualizado_en'] = hoyColombia();
    }
    if (dto.cupoTotal !== undefined) patch['cupo_total'] = dto.cupoTotal;
    if (dto.diaCorte !== undefined) patch['dia_corte'] = dto.diaCorte;
    if (dto.diaPago !== undefined) patch['dia_pago'] = dto.diaPago;

    const { data, error } = await this.supabase.client
      .from('cuentas')
      .update(patch)
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Cuenta no encontrada');
    return toCuenta(data);
  }

  async remove(hogarId: string, id: string): Promise<void> {
    const { count, error: countError } = await this.supabase.client
      .from('cuentas')
      .select('id', { count: 'exact', head: true })
      .eq('cuenta_padre_id', id);
    throwIfError(countError);
    if (count) {
      throw new BadRequestException('Esta cuenta tiene bolsillos: elimínalos primero');
    }

    const { error } = await this.supabase.client.from('cuentas').delete().eq('id', id).eq('hogar_id', hogarId);
    throwIfError(error);
  }

  // Lo que se tiene (plata disponible, inversiones y bienes) menos lo
  // que se debe (tarjetas y el saldo pendiente de los creditos activos).
  // Las cuentas en USD/EUR se convierten a COP con la ultima tasa
  // conocida antes de sumar, asi que todo el patrimonio queda en COP.
  async patrimonio(hogarId: string): Promise<Patrimonio> {
    const cuentas = await this.findByHogar(hogarId);
    const tasas = await this.tasasCambio.ultimasTasas();
    const aCop = (c: Cuenta) => (c.moneda === 'COP' ? c.saldo : c.saldo * (tasas[c.moneda as 'USD' | 'EUR'] || 0));
    const sumar = (tipos: string[]) =>
      cuentas.filter((c) => tipos.includes(c.tipo)).reduce((suma, c) => suma + aCop(c), 0);
    const dineroDeTerceros = await this.dineroDeTerceros(hogarId);
    // La plata de terceros esta en nuestras cuentas pero no es nuestra.
    const disponible = sumar(TIPOS_DISPONIBLES) - dineroDeTerceros;
    const inversiones = sumar(['inversion']);
    const bienes = sumar(['bien']);
    const deudaTarjetas = sumar(['tarjeta_credito']);

    const { data: creditos, error } = await this.supabase.client
      .from('obligaciones')
      .select('saldo_pendiente')
      .eq('hogar_id', hogarId)
      .eq('activa', true)
      .not('banco', 'is', null);
    throwIfError(error);

    const conSaldo = (creditos ?? []).filter((c: any) => c.saldo_pendiente != null);
    const deudaCreditos = conSaldo.reduce((suma: number, c: any) => suma + Number(c.saldo_pendiente), 0);

    return {
      disponible,
      dineroDeTerceros,
      inversiones,
      bienes,
      deudaTarjetas,
      deudaCreditos,
      creditosSinSaldo: (creditos ?? []).length - conSaldo.length,
      patrimonioNeto: disponible + inversiones + bienes - deudaTarjetas - deudaCreditos,
    };
  }

  private async dineroDeTerceros(hogarId: string): Promise<number> {
    const { data, error } = await this.supabase.client
      .from('terceros_movimientos')
      .select('tipo, monto')
      .eq('hogar_id', hogarId);
    throwIfError(error);
    return (data ?? []).reduce((s: number, m: any) => s + (m.tipo === 'entrada' ? 1 : -1) * Number(m.monto), 0);
  }

  // Guarda (o reescribe) el patrimonio del mes en curso. Lo llama el cron
  // diario y tambien la consulta del historico, para que el mes actual
  // siempre refleje los saldos de hoy.
  async registrarFoto(hogarId: string): Promise<void> {
    const p = await this.patrimonio(hogarId);
    const { error } = await this.supabase.client.from('patrimonio_historico').upsert({
      hogar_id: hogarId,
      periodo: `${hoyColombia().slice(0, 7)}-01`,
      disponible: p.disponible,
      inversiones: p.inversiones,
      bienes: p.bienes,
      deudas: p.deudaTarjetas + p.deudaCreditos,
      patrimonio_neto: p.patrimonioNeto,
      actualizado_en: new Date().toISOString(),
    });
    throwIfError(error);
  }

  async historico(hogarId: string): Promise<PatrimonioMes[]> {
    await this.registrarFoto(hogarId);
    const { data, error } = await this.supabase.client
      .from('patrimonio_historico')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('periodo', { ascending: false })
      .limit(24);
    throwIfError(error);

    return (data ?? []).reverse().map((row: any) => ({
      periodo: String(row.periodo).slice(0, 7),
      disponible: Number(row.disponible),
      inversiones: Number(row.inversiones),
      bienes: Number(row.bienes),
      deudas: Number(row.deudas),
      patrimonioNeto: Number(row.patrimonio_neto),
    }));
  }

  async hogaresConCuentas(): Promise<string[]> {
    const { data, error } = await this.supabase.client.from('cuentas').select('hogar_id');
    throwIfError(error);
    return [...new Set((data ?? []).map((row: any) => row.hogar_id as string))];
  }
}
