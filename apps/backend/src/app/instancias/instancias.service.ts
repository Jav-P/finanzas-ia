import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  EstadoInstancia,
  InstanciaConDetalle,
  Obligacion,
  Pago,
  RegistrarPagoDto,
} from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { MovimientosService } from '../cuentas/movimientos.service';
import { toCategoria, toInstancia, toObligacion, toPago } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';
import { asegurarDelHogar } from '../common/pertenencia';

const BUCKET = 'comprobantes';

// No hay FKs en el schema (decision deliberada, ver supabase/migrations),
// asi que PostgREST no puede hacer resource embedding: el join entre
// instancias/obligaciones/categorias/pagos se arma aqui, en la app.
@Injectable()
export class InstanciasService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly movimientos: MovimientosService,
  ) {}

  async findAll(
    hogarId: string,
    usuarioId?: string,
    estado?: EstadoInstancia,
    conComprobantes = false,
  ): Promise<InstanciaConDetalle[]> {
    let obligacionesQuery = this.supabase.client
      .from('obligaciones')
      .select('*')
      .eq('hogar_id', hogarId);

    if (usuarioId) {
      obligacionesQuery = obligacionesQuery.or(
        `usuario_responsable_id.eq.${usuarioId},usuario_responsable_id.is.null`,
      );
    }

    const { data: obligacionRows, error: obligacionesError } = await obligacionesQuery;
    throwIfError(obligacionesError);
    if (!obligacionRows || !obligacionRows.length) return [];

    const obligacionIds = obligacionRows.map((o) => o.id);

    let instanciasQuery = this.supabase.client
      .from('obligacion_instancias')
      .select('*')
      .in('obligacion_id', obligacionIds)
      .order('fecha_vencimiento');

    const { data: instanciaRows, error: instanciasError } = await instanciasQuery;
    throwIfError(instanciasError);
    const instancias = instanciaRows ?? [];

    const [categoriaRows, pagoRows] = await Promise.all([
      this.fetchCategorias(hogarId),
      this.fetchPagos(instancias.map((i) => i.id)),
    ]);

    const obligacionesById = new Map(obligacionRows.map((o) => [o.id, toObligacion(o)]));
    const categoriasById = new Map(categoriaRows.map((c) => [c.id, toCategoria(c)]));
    const pagosByInstancia = this.agruparPagos(pagoRows);

    const enriched = instancias.map((row) =>
      this.enrich(row, obligacionesById, categoriasById, pagosByInstancia),
    );
    // Firmar las URLs de los comprobantes es una llamada extra a Storage: solo
    // cuando la pantalla las necesita (Comprobantes), no en Hoy/Pagos/Gestión.
    if (conComprobantes) await this.withSignedUrls(enriched);

    return estado ? enriched.filter((i) => i.estado === estado) : enriched;
  }

  async findOne(hogarId: string, id: string): Promise<InstanciaConDetalle> {
    const { instanciaRow, obligacionRow } = await this.buscarDelHogar(hogarId, id);

    const [categoriaRows, pagoRows] = await Promise.all([
      this.fetchCategorias(hogarId),
      this.fetchPagos([id]),
    ]);

    const obligacionesById = new Map([[obligacionRow.id, toObligacion(obligacionRow)]]);
    const categoriasById = new Map(categoriaRows.map((c) => [c.id, toCategoria(c)]));
    const pagosByInstancia = this.agruparPagos(pagoRows);

    const enriched = this.enrich(instanciaRow, obligacionesById, categoriasById, pagosByInstancia);
    enriched.pagos = await Promise.all(enriched.pagos.map((p) => this.withSignedUrl(p)));

    return enriched;
  }

  async registrarPago(
    hogarId: string,
    instanciaId: string,
    dto: RegistrarPagoDto,
    file?: Express.Multer.File,
  ): Promise<Pago> {
    const { instanciaRow, obligacionRow } = await this.buscarDelHogar(hogarId, instanciaId);
    await asegurarDelHogar(this.supabase.client, hogarId, {
      usuarios: [dto.usuarioPagoId],
      cuentas: [dto.cuentaId],
    });

    const yaPagado = await this.totalPagado(instanciaId);
    const restante = Number(instanciaRow.monto) - yaPagado;
    // En las de valor variable el monto de la obligacion es solo un
    // estimado: lo que se paga define el valor real de esa cuota.
    const variable = !!obligacionRow.monto_variable;

    if (!variable && dto.montoPagado > restante + 0.01) {
      throw new BadRequestException(
        `El monto pagado (${dto.montoPagado}) supera lo que falta por pagar de esta obligación (${restante}). ` +
          'Si vas a dividir el pago en varios comprobantes, entre todos no pueden sumar más del total.',
      );
    }

    // La foto es opcional: se puede marcar como pagado sin comprobante.
    let path: string | null = null;
    if (file) {
      path = `${instanciaId}/${Date.now()}-${file.originalname}`;
      const { error: uploadError } = await this.supabase.client.storage
        .from(BUCKET)
        .upload(path, file.buffer, { contentType: file.mimetype });
      throwIfError(uploadError);
    }

    const { data: pagoRow, error: pagoError } = await this.supabase.client
      .from('pagos')
      .insert({
        instancia_id: instanciaId,
        usuario_pago_id: dto.usuarioPagoId,
        fecha_pago: dto.fechaPago,
        monto_pagado: dto.montoPagado,
        url_comprobante: path,
        cuenta_id: dto.cuentaId ?? null,
        cuotas: await this.cuotasValidas(hogarId, dto.cuentaId, dto.cuotas),
      })
      .select()
      .single();
    throwIfError(pagoError);

    if (dto.cuentaId) {
      await this.movimientos.registrarPago({
        id: pagoRow.id,
        cuentaId: dto.cuentaId,
        hogarId,
        fecha: dto.fechaPago,
        monto: dto.montoPagado,
        descripcion: obligacionRow.descripcion,
      });
    }

    // Si se paga con plata de un tercero, es una salida de su fondo.
    if (obligacionRow.fondo_tercero_id) {
      const { error: fondoError } = await this.supabase.client.from('terceros_movimientos').insert({
        hogar_id: hogarId,
        fondo_id: obligacionRow.fondo_tercero_id,
        tipo: 'salida',
        monto: dto.montoPagado,
        fecha: dto.fechaPago,
        descripcion: obligacionRow.descripcion,
        pago_id: pagoRow.id,
      });
      throwIfError(fondoError);
    }

    const nuevoTotal = yaPagado + dto.montoPagado;
    if (variable) {
      const { error: updateError } = await this.supabase.client
        .from('obligacion_instancias')
        .update({ estado: 'pagado', monto: nuevoTotal })
        .eq('id', instanciaId);
      throwIfError(updateError);
      await this.actualizarEstimado(obligacionRow.id);
    } else if (nuevoTotal >= Number(instanciaRow.monto) - 0.01) {
      const { error: updateError } = await this.supabase.client
        .from('obligacion_instancias')
        .update({ estado: 'pagado' })
        .eq('id', instanciaId);
      throwIfError(updateError);
    }

    return this.withSignedUrl(toPago(pagoRow));
  }

  // Elimina un comprobante puntual (y su archivo en Storage). Si la
  // instancia estaba marcada pagado (porque este comprobante era el que
  // completaba el total), vuelve a pendiente.
  // Las cuotas solo aplican si se paga con tarjeta de credito (1..60).
  private async cuotasValidas(hogarId: string, cuentaId: string | null | undefined, cuotas?: number | null): Promise<number> {
    const n = Math.round(Number(cuotas ?? 1));
    if (!cuentaId || !Number.isFinite(n) || n <= 1) return 1;
    const { data, error } = await this.supabase.client
      .from('cuentas')
      .select('tipo')
      .eq('id', cuentaId)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(error);
    return data?.tipo === 'tarjeta_credito' ? Math.min(60, n) : 1;
  }

  // El estimado de una obligacion variable pasa a ser el promedio de
  // sus ultimas 3 cuotas pagadas, para que la proxima ya salga cercana.
  private async actualizarEstimado(obligacionId: string): Promise<void> {
    const { data } = await this.supabase.client
      .from('obligacion_instancias')
      .select('monto')
      .eq('obligacion_id', obligacionId)
      .eq('estado', 'pagado')
      .order('fecha_vencimiento', { ascending: false })
      .limit(3);
    const montos = (data ?? []).map((r) => Number(r.monto));
    if (!montos.length) return;
    const promedio = Math.round(montos.reduce((a, b) => a + b, 0) / montos.length);
    await this.supabase.client.from('obligaciones').update({ monto: promedio }).eq('id', obligacionId);
  }

  async revertirPago(hogarId: string, instanciaId: string, pagoId: string): Promise<void> {
    const { obligacionRow } = await this.buscarDelHogar(hogarId, instanciaId);

    const { data: pagoRow, error } = await this.supabase.client
      .from('pagos')
      .select('*')
      .eq('id', pagoId)
      .eq('instancia_id', instanciaId)
      .maybeSingle();
    throwIfError(error);
    if (!pagoRow) throw new NotFoundException('Ese comprobante no existe para esta instancia');

    await this.movimientos.eliminarDe('pago_id', pagoId);
    await this.supabase.client.from('terceros_movimientos').delete().eq('pago_id', pagoId);

    const { error: deleteError } = await this.supabase.client.from('pagos').delete().eq('id', pagoId);
    throwIfError(deleteError);

    if (pagoRow.url_comprobante) {
      await this.supabase.client.storage.from(BUCKET).remove([pagoRow.url_comprobante]);
    }

    // En una variable, al quedar pendiente vuelve al estimado.
    const { error: updateError } = await this.supabase.client
      .from('obligacion_instancias')
      .update(obligacionRow.monto_variable ? { estado: 'pendiente', monto: obligacionRow.monto } : { estado: 'pendiente' })
      .eq('id', instanciaId);
    throwIfError(updateError);
  }

  // Las instancias no tienen hogar_id propio: lo define su obligacion.
  private async buscarDelHogar(hogarId: string, instanciaId: string) {
    const { data: instanciaRow, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('*')
      .eq('id', instanciaId)
      .maybeSingle();
    throwIfError(error);
    if (!instanciaRow) throw new NotFoundException('Instancia no encontrada');

    const { data: obligacionRow, error: obligacionError } = await this.supabase.client
      .from('obligaciones')
      .select('*')
      .eq('id', instanciaRow.obligacion_id)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(obligacionError);
    if (!obligacionRow) throw new NotFoundException('Instancia no encontrada');

    return { instanciaRow, obligacionRow };
  }

  private async totalPagado(instanciaId: string): Promise<number> {
    const pagos = await this.fetchPagos([instanciaId]);
    return pagos.reduce((sum, p) => sum + Number(p.monto_pagado), 0);
  }

  private async withSignedUrl(pago: Pago): Promise<Pago> {
    if (!pago.urlComprobante) return pago;
    const { data, error } = await this.supabase.client.storage
      .from(BUCKET)
      .createSignedUrl(pago.urlComprobante, 3600);
    if (error || !data) return pago;
    return { ...pago, urlComprobante: data.signedUrl };
  }

  // Firma en lote (una sola llamada a Storage) los comprobantes de
  // todos los pagos de una lista de instancias, mutandolas in-place.
  private async withSignedUrls(instancias: InstanciaConDetalle[]): Promise<void> {
    const paths = instancias.flatMap((i) => i.pagos.map((p) => p.urlComprobante)).filter((p): p is string => !!p);
    if (!paths.length) return;

    const { data, error } = await this.supabase.client.storage
      .from(BUCKET)
      .createSignedUrls(paths, 3600);
    if (error || !data) return;

    const urlPorPath = new Map(data.map((d) => [d.path, d.signedUrl]));
    for (const instancia of instancias) {
      instancia.pagos = instancia.pagos.map((p) =>
        p.urlComprobante && urlPorPath.get(p.urlComprobante)
          ? { ...p, urlComprobante: urlPorPath.get(p.urlComprobante)! }
          : p,
      );
    }
  }

  private enrich(
    instanciaRow: any,
    obligacionesById: Map<string, Obligacion>,
    categoriasById: Map<string, ReturnType<typeof toCategoria>>,
    pagosByInstancia: Map<string, Pago[]>,
  ): InstanciaConDetalle {
    const instancia = toInstancia(instanciaRow);
    const obligacion = obligacionesById.get(instancia.obligacionId);
    if (!obligacion) {
      throw new NotFoundException(`Obligacion ${instancia.obligacionId} no encontrada`);
    }
    const categoria = categoriasById.get(obligacion.categoriaId);
    if (!categoria) {
      throw new NotFoundException(`Categoria ${obligacion.categoriaId} no encontrada`);
    }
    const pagos = pagosByInstancia.get(instancia.id) ?? [];
    const totalPagado = pagos.reduce((sum, p) => sum + p.montoPagado, 0);
    const saldoPendienteDePago = Math.max(0, instancia.monto - totalPagado);

    const estado: EstadoInstancia =
      instancia.estado === 'pendiente' && instancia.fechaVencimiento < today()
        ? 'vencido'
        : instancia.estado;

    return { ...instancia, estado, obligacion, categoria, pagos, totalPagado, saldoPendienteDePago };
  }

  private agruparPagos(pagoRows: any[]): Map<string, Pago[]> {
    const mapa = new Map<string, Pago[]>();
    for (const row of pagoRows) {
      const pago = toPago(row);
      const lista = mapa.get(pago.instanciaId) ?? [];
      lista.push(pago);
      mapa.set(pago.instanciaId, lista);
    }
    return mapa;
  }

  private async fetchCategorias(hogarId: string) {
    const { data, error } = await this.supabase.client
      .from('categorias')
      .select('*')
      .or(`hogar_id.is.null,hogar_id.eq.${hogarId}`);
    throwIfError(error);
    return data ?? [];
  }

  private async fetchPagos(instanciaIds: string[]) {
    if (!instanciaIds.length) return [];
    const { data, error } = await this.supabase.client
      .from('pagos')
      .select('*')
      .in('instancia_id', instanciaIds);
    throwIfError(error);
    return data ?? [];
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}
