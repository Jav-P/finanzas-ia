import { hoyColombia, periodEnd } from '../common/period';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type {
  CreateObligacionDto,
  CreditoResumen,
  GenerarInstanciasResultado,
  Obligacion,
  UpdateObligacionDto,
} from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { MovimientosService } from '../cuentas/movimientos.service';
import { toCategoria, toObligacion } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';
import { asegurarDelHogar } from '../common/pertenencia';

const BUCKET_COMPROBANTES = 'comprobantes';
const UNIQUE_VIOLATION = '23505';
const TOPE_ITERACIONES = 60; // salvaguarda: max instancias a generar por obligacion en una corrida

function firstDayOfMonth(dateIso: string): string {
  return `${dateIso.slice(0, 7)}-01`;
}

function hoyIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateIso: string, dias: number): string {
  const fecha = new Date(`${dateIso}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

// Fecha de un mes (YYYY-MM-..) en un dia dado, sin pasarse del fin de mes.
function fechaMensual(cualquierDiaDelMes: string, dia: number): string {
  const [anio, mes] = cualquierDiaDelMes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return `${anio}-${String(mes).padStart(2, '0')}-${String(Math.min(Math.max(1, dia), ultimo)).padStart(2, '0')}`;
}

function addMonths(dateIso: string, meses: number): string {
  const fecha = new Date(`${dateIso}T00:00:00Z`);
  fecha.setUTCMonth(fecha.getUTCMonth() + meses);
  return fecha.toISOString().slice(0, 10);
}

@Injectable()
export class ObligacionesService {
  private readonly logger = new Logger(ObligacionesService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly movimientos: MovimientosService,
  ) {}

  async create(hogarId: string, dto: CreateObligacionDto): Promise<Obligacion> {
    await this.validarReferencias(hogarId, dto);
    const { data: obligacionRow, error } = await this.supabase.client
      .from('obligaciones')
      .insert({
        hogar_id: hogarId,
        usuario_responsable_id: dto.usuarioResponsableId ?? null,
        categoria_id: dto.categoriaId,
        descripcion: dto.descripcion,
        monto: dto.monto,
        recurrencia: dto.recurrencia,
        dia_vencimiento: dto.diaVencimiento ?? null,
        numero_cuotas: dto.numeroCuotas ?? null,
        fecha_inicio: dto.fechaInicio,
        fondo_tercero_id: dto.fondoTerceroId ?? null,
        monto_variable: dto.montoVariable ?? false,
        cada_meses: dto.recurrencia === 'mensual' ? this.cadaMeses(dto.cadaMeses) : 1,
        banco: dto.banco ?? null,
        tasa_interes: dto.tasaInteres ?? null,
        saldo_pendiente: dto.saldoPendiente ?? null,
        saldo_actualizado_en: dto.saldoPendiente != null ? hoyIso() : null,
      })
      .select()
      .single();

    throwIfError(error);

    // La primera instancia se genera de inmediato; las siguientes (para
    // obligaciones mensuales/diarias) las genera generarPendientes().
    const periodo =
      dto.recurrencia === 'diaria' ? dto.fechaInicio : firstDayOfMonth(dto.fechaInicio);

    const { error: instanciaError } = await this.supabase.client
      .from('obligacion_instancias')
      .insert({
        obligacion_id: obligacionRow.id,
        periodo,
        fecha_vencimiento: dto.fechaInicio,
        monto: dto.monto,
      });

    throwIfError(instanciaError);

    return toObligacion(obligacionRow);
  }

  // Cada cuantos meses se repite: entero entre 1 y 12.
  private cadaMeses(valor?: number | null): number {
    const n = Math.round(Number(valor ?? 1));
    return Number.isFinite(n) ? Math.min(12, Math.max(1, n)) : 1;
  }

  async findOne(hogarId: string, id: string): Promise<Obligacion> {
    const { data, error } = await this.supabase.client
      .from('obligaciones')
      .select('*')
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Obligacion no encontrada');
    return toObligacion(data);
  }

  async update(hogarId: string, id: string, dto: UpdateObligacionDto): Promise<Obligacion> {
    await this.validarReferencias(hogarId, dto);
    const patch: Record<string, unknown> = {};
    if (dto.usuarioResponsableId !== undefined) patch['usuario_responsable_id'] = dto.usuarioResponsableId;
    if (dto.categoriaId !== undefined) patch['categoria_id'] = dto.categoriaId;
    if (dto.descripcion !== undefined) patch['descripcion'] = dto.descripcion;
    if (dto.monto !== undefined) patch['monto'] = dto.monto;
    if (dto.recurrencia !== undefined) patch['recurrencia'] = dto.recurrencia;
    if (dto.diaVencimiento !== undefined) patch['dia_vencimiento'] = dto.diaVencimiento;
    if (dto.numeroCuotas !== undefined) patch['numero_cuotas'] = dto.numeroCuotas;
    if (dto.fechaInicio !== undefined) patch['fecha_inicio'] = dto.fechaInicio;
    if (dto.fondoTerceroId !== undefined) patch['fondo_tercero_id'] = dto.fondoTerceroId;
    if (dto.montoVariable !== undefined) patch['monto_variable'] = dto.montoVariable;
    if (dto.cadaMeses !== undefined) patch['cada_meses'] = this.cadaMeses(dto.cadaMeses);
    if (dto.banco !== undefined) patch['banco'] = dto.banco;
    if (dto.tasaInteres !== undefined) patch['tasa_interes'] = dto.tasaInteres;
    if (dto.saldoPendiente !== undefined) {
      patch['saldo_pendiente'] = dto.saldoPendiente;
      patch['saldo_actualizado_en'] = dto.saldoPendiente != null ? hoyIso() : null;
    }

    const { data, error } = await this.supabase.client
      .from('obligaciones')
      .update(patch)
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Obligacion no encontrada');

    // La(s) instancia(s) ya generadas no se recalculan solas: el monto y
    // la fecha de vencimiento se copian al crearse (para no alterar el
    // historial de cuotas ya pasadas). Pero si esta obligacion todavia
    // tiene una unica instancia sin pagar (tipicamente: se acaba de crear
    // y el usuario esta corrigiendo un error de fecha/monto), la
    // sincronizamos con el nuevo valor para que el cambio se vea reflejado.
    if (dto.fechaInicio !== undefined || dto.monto !== undefined) {
      await this.sincronizarInstanciaUnicaPendiente(toObligacion(data));
    }
    // En las mensuales, cambiar el dia de vencimiento o el monto tambien
    // corrige las cuotas que siguen sin pagar (las ya pagadas no se tocan).
    if (data.recurrencia === 'mensual' && (dto.diaVencimiento !== undefined || dto.fechaInicio !== undefined || dto.monto !== undefined)) {
      await this.alinearCuotasSinPagar(toObligacion(data), dto);
    }

    return toObligacion(data);
  }

  private async validarReferencias(hogarId: string, dto: UpdateObligacionDto): Promise<void> {
    await asegurarDelHogar(this.supabase.client, hogarId, {
      categorias: [dto.categoriaId],
      usuarios: [dto.usuarioResponsableId],
    });
  }

  // Dia del mes en que vence una obligacion mensual.
  private diaDe(obligacion: Obligacion): number {
    return obligacion.diaVencimiento ?? Number(obligacion.fechaInicio.slice(8));
  }

  // Devuelve cuantas cuotas cambio.
  private async alinearCuotasSinPagar(obligacion: Obligacion, dto: UpdateObligacionDto): Promise<number> {
    const { data: instancias, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('*')
      .eq('obligacion_id', obligacion.id)
      .neq('estado', 'pagado');
    throwIfError(error);
    if (!instancias?.length) return 0;

    // Una cuota con abonos ya registrados se deja como esta.
    const { data: pagos, error: pagosError } = await this.supabase.client
      .from('pagos')
      .select('instancia_id')
      .in('instancia_id', instancias.map((i) => i.id));
    throwIfError(pagosError);
    const conPagos = new Set((pagos ?? []).map((p) => p.instancia_id));

    const cambiaDia = dto.diaVencimiento !== undefined || dto.fechaInicio !== undefined;
    let cambiadas = 0;
    for (const instancia of instancias) {
      if (conPagos.has(instancia.id)) continue;
      const patch: Record<string, unknown> = {};
      // Solo se escribe lo que de verdad cambia (antes se reescribia todo en cada llamada).
      if (cambiaDia) {
        const fecha = fechaMensual(instancia.periodo, this.diaDe(obligacion));
        if (fecha !== instancia.fecha_vencimiento) patch['fecha_vencimiento'] = fecha;
      }
      if (dto.monto !== undefined && !obligacion.montoVariable && Number(instancia.monto) !== obligacion.monto) {
        patch['monto'] = obligacion.monto;
      }
      if (!Object.keys(patch).length) continue;
      const { error: updateError } = await this.supabase.client
        .from('obligacion_instancias')
        .update(patch)
        .eq('id', instancia.id);
      throwIfError(updateError);
      cambiadas++;
    }
    return cambiadas;
  }

  private async sincronizarInstanciaUnicaPendiente(obligacion: Obligacion): Promise<void> {
    const { data: instancias, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('*')
      .eq('obligacion_id', obligacion.id);
    throwIfError(error);
    if (!instancias || instancias.length !== 1 || instancias[0].estado !== 'pendiente') return;

    const periodo =
      obligacion.recurrencia === 'diaria' ? obligacion.fechaInicio : firstDayOfMonth(obligacion.fechaInicio);

    const { error: updateError } = await this.supabase.client
      .from('obligacion_instancias')
      .update({ periodo, fecha_vencimiento: obligacion.fechaInicio, monto: obligacion.monto })
      .eq('id', instancias[0].id);
    throwIfError(updateError);
  }

  // Actualizacion rapida del saldo pendiente de un credito (uso mensual,
  // sin pasar por el formulario completo de editar obligacion).
  async actualizarSaldo(hogarId: string, id: string, saldoPendiente: number): Promise<Obligacion> {
    const { data, error } = await this.supabase.client
      .from('obligaciones')
      .update({ saldo_pendiente: saldoPendiente, saldo_actualizado_en: hoyIso() })
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Obligacion no encontrada');
    return toObligacion(data);
  }

  async desactivar(hogarId: string, id: string): Promise<Obligacion> {
    const { data, error } = await this.supabase.client
      .from('obligaciones')
      .update({ activa: false })
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!data) throw new NotFoundException('Obligacion no encontrada');
    return toObligacion(data);
  }

  // Elimina la obligacion junto con todas sus instancias y pagos (y los
  // comprobantes en Storage). Para "ya no aplica pero quiero conservar
  // el historial" usar desactivar() en vez de esto.
  async remove(hogarId: string, id: string): Promise<void> {
    // Antes de tocar instancias, pagos o archivos: confirmar que es suya.
    await this.findOne(hogarId, id);

    const { data: instanciaRows, error: instanciasError } = await this.supabase.client
      .from('obligacion_instancias')
      .select('id')
      .eq('obligacion_id', id);
    throwIfError(instanciasError);

    const instanciaIds = (instanciaRows ?? []).map((i: any) => i.id);

    if (instanciaIds.length) {
      const { data: pagoRows, error: pagosError } = await this.supabase.client
        .from('pagos')
        .select('id, url_comprobante')
        .in('instancia_id', instanciaIds);
      throwIfError(pagosError);

      for (const pago of pagoRows ?? []) {
        await this.movimientos.eliminarDe('pago_id', pago.id);
      }

      const paths = (pagoRows ?? []).map((p: any) => p.url_comprobante).filter(Boolean);
      if (paths.length) {
        await this.supabase.client.storage.from(BUCKET_COMPROBANTES).remove(paths);
      }

      const { error: deletePagosError } = await this.supabase.client
        .from('pagos')
        .delete()
        .in('instancia_id', instanciaIds);
      throwIfError(deletePagosError);

      const { error: deleteInstanciasError } = await this.supabase.client
        .from('obligacion_instancias')
        .delete()
        .eq('obligacion_id', id);
      throwIfError(deleteInstanciasError);
    }

    const { error } = await this.supabase.client.from('obligaciones').delete().eq('id', id);
    throwIfError(error);
  }

  // Genera las instancias que ya deberian existir (obligaciones mensual/
  // diaria cuya ultima instancia quedo en el pasado). Se puede llamar a
  // mano (endpoint) o via cron; "atrapa" varios periodos de una vez si
  // hace falta (ej. si el proceso estuvo caido unos dias).
  // Sin hogarId recorre todos los hogares (solo para los cron).
  async generarPendientes(hogarId?: string): Promise<GenerarInstanciasResultado> {
    let query = this.supabase.client
      .from('obligaciones')
      .select('*')
      .eq('activa', true)
      .in('recurrencia', ['mensual', 'diaria']);
    if (hogarId) query = query.eq('hogar_id', hogarId);
    const { data: obligacionRows, error } = await query;
    throwIfError(error);

    const obligaciones = obligacionRows ?? [];
    const hoy = hoyIso();
    let instanciasCreadas = 0;
    let instanciasAjustadas = 0;

    // En tandas en paralelo: antes se revisaba una obligacion tras otra y cada
    // una hace varias consultas, asi que el tiempo crecia con cada obligacion.
    const TANDA = 6;
    for (let i = 0; i < obligaciones.length; i += TANDA) {
      await Promise.all(
        obligaciones.slice(i, i + TANDA).map(async (obligacionRow) => {
          const obligacion = toObligacion(obligacionRow);
          // Autocorreccion: si la obligacion mensual cambio de dia, las cuotas
          // sin pagar que quedaron con la fecha vieja se alinean aqui.
          if (obligacion.recurrencia === 'mensual') {
            instanciasAjustadas += await this.alinearCuotasSinPagar(obligacion, { diaVencimiento: obligacion.diaVencimiento });
          }
          instanciasCreadas += await this.generarPendientesDeObligacion(obligacion, hoy);
        }),
      );
    }

    this.logger.log(
      `generarPendientes: ${obligaciones.length} obligaciones revisadas, ${instanciasCreadas} instancias creadas`,
    );

    return { obligacionesRevisadas: obligaciones.length, instanciasCreadas, instanciasAjustadas };
  }

  private async generarPendientesDeObligacion(obligacion: Obligacion, hoy: string): Promise<number> {
    const { data: ultimaInstancia, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('*')
      .eq('obligacion_id', obligacion.id)
      .order('fecha_vencimiento', { ascending: false })
      .limit(1)
      .maybeSingle();
    throwIfError(error);
    if (!ultimaInstancia) return 0; // no deberia pasar: create() siempre genera la primera

    let ultimaFecha: string = ultimaInstancia.fecha_vencimiento;
    let cuotasGeneradas: number | null = null;
    let creadas = 0;

    for (let i = 0; i < TOPE_ITERACIONES; i++) {
      const siguienteFecha =
        obligacion.recurrencia === 'diaria'
          ? addDays(ultimaFecha, 1)
          : fechaMensual(addMonths(`${ultimaFecha.slice(0, 7)}-01`, obligacion.cadaMeses || 1), this.diaDe(obligacion));

      // Las diarias se generan dia a dia; las mensuales se generan por
      // adelantado hasta el fin del mes en curso, para poder ver (y
      // adelantar) lo que falta por pagar este mes.
      const limite = obligacion.recurrencia === 'diaria' ? hoy : periodEnd(hoyColombia().slice(0, 7));
      if (siguienteFecha > limite) break;

      if (obligacion.numeroCuotas != null) {
        if (cuotasGeneradas === null) {
          cuotasGeneradas = await this.contarInstancias(obligacion.id);
        }
        if (cuotasGeneradas >= obligacion.numeroCuotas) {
          await this.supabase.client
            .from('obligaciones')
            .update({ activa: false })
            .eq('id', obligacion.id);
          break;
        }
      }

      const periodo =
        obligacion.recurrencia === 'diaria' ? siguienteFecha : firstDayOfMonth(siguienteFecha);

      const { error: insertError } = await this.supabase.client.from('obligacion_instancias').insert({
        obligacion_id: obligacion.id,
        periodo,
        fecha_vencimiento: siguienteFecha,
        monto: obligacion.monto,
      });

      if (insertError && (insertError as { code?: string }).code !== UNIQUE_VIOLATION) {
        throwIfError(insertError);
      }
      if (!insertError) {
        creadas++;
        if (cuotasGeneradas !== null) cuotasGeneradas++;
      }

      ultimaFecha = siguienteFecha;
    }

    return creadas;
  }

  private async contarInstancias(obligacionId: string): Promise<number> {
    const { count, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('*', { count: 'exact', head: true })
      .eq('obligacion_id', obligacionId);
    throwIfError(error);
    return count ?? 0;
  }

  // Un credito es cualquier obligacion con banco asignado. No hace falta
  // un flag aparte: si tiene banco, es un credito.
  async listCreditos(hogarId: string): Promise<CreditoResumen[]> {
    const { data: obligacionRows, error } = await this.supabase.client
      .from('obligaciones')
      .select('*')
      .eq('hogar_id', hogarId)
      .not('banco', 'is', null);
    throwIfError(error);

    const obligaciones = (obligacionRows ?? []).map(toObligacion);
    if (!obligaciones.length) return [];

    const obligacionIds = obligaciones.map((o) => o.id);
    const [{ data: categoriaRows, error: categoriaError }, { data: instanciaRows, error: instanciaError }] =
      await Promise.all([
        this.supabase.client.from('categorias').select('*').or(`hogar_id.is.null,hogar_id.eq.${hogarId}`),
        this.supabase.client
          .from('obligacion_instancias')
          .select('*')
          .in('obligacion_id', obligacionIds)
          .order('fecha_vencimiento'),
      ]);
    throwIfError(categoriaError);
    throwIfError(instanciaError);

    const categoriasById = new Map((categoriaRows ?? []).map((c) => [c.id, toCategoria(c)]));

    return obligaciones.map((obligacion) => {
      const instancias = (instanciaRows ?? []).filter((i) => i.obligacion_id === obligacion.id);
      const cuotasPagadas = instancias.filter((i) => i.estado === 'pagado').length;
      const proxima = instancias.find((i) => i.estado !== 'pagado');

      return {
        obligacionId: obligacion.id,
        descripcion: obligacion.descripcion,
        categoriaNombre: categoriasById.get(obligacion.categoriaId)?.nombre ?? '—',
        banco: obligacion.banco,
        tasaInteres: obligacion.tasaInteres,
        montoCuota: obligacion.monto,
        numeroCuotas: obligacion.numeroCuotas,
        cuotasPagadas,
        cuotasRestantes: obligacion.numeroCuotas != null ? obligacion.numeroCuotas - cuotasPagadas : null,
        proximaFechaVencimiento: proxima ? proxima.fecha_vencimiento : null,
        activa: obligacion.activa,
        saldoPendiente: obligacion.saldoPendiente,
        saldoActualizadoEn: obligacion.saldoActualizadoEn,
      };
    });
  }
}
