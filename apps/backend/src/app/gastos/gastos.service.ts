import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateGastoDto, GastoConItems, UpdateGastoDto } from '@finanzas-ia/shared-types';
import { SupabaseService } from '../supabase/supabase.service';
import { MovimientosService } from '../cuentas/movimientos.service';
import { toGasto, toGastoItem } from '../common/mappers';
import { throwIfError } from '../common/throw-if-error';
import { asegurarDelHogar } from '../common/pertenencia';

const BUCKET_COMPROBANTES = 'comprobantes';

export interface CrearGastoRapidoInput {
  usuarioId: string;
  categoriaId: string;
  descripcion: string;
  montoTotal: number;
  fecha: string;
  cuentaId?: string | null;
}

@Injectable()
export class GastosService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly movimientos: MovimientosService,
  ) {}

  async findByHogar(
    hogarId: string,
    desde?: string,
    hasta?: string,
  ): Promise<GastoConItems[]> {
    let query = this.supabase.client
      .from('gastos')
      .select('*')
      .eq('hogar_id', hogarId)
      .order('fecha', { ascending: false });

    if (desde) query = query.gte('fecha', desde);
    if (hasta) query = query.lte('fecha', hasta);

    const { data: gastoRows, error } = await query;
    throwIfError(error);
    const gastos = gastoRows ?? [];
    if (!gastos.length) return [];

    const itemsByGasto = await this.fetchItemsAgrupados(gastos.map((g: any) => g.id));

    const conItems = gastos.map((row: any) => ({
      ...toGasto(row),
      items: itemsByGasto.get(row.id) ?? [],
    }));

    return this.withSignedUrls(conItems);
  }

  async findOne(hogarId: string, id: string): Promise<GastoConItems> {
    const gastoRow = await this.buscarDelHogar(hogarId, id);

    const itemsByGasto = await this.fetchItemsAgrupados([id]);
    const [gasto] = await this.withSignedUrls([{ ...toGasto(gastoRow), items: itemsByGasto.get(id) ?? [] }]);
    return gasto;
  }

  // Las cuotas solo aplican a compras con tarjeta de credito (1..60).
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

  async create(hogarId: string, dto: CreateGastoDto): Promise<GastoConItems> {
    await this.validarReferencias(hogarId, dto);
    const { data: gastoRow, error } = await this.supabase.client
      .from('gastos')
      .insert({
        hogar_id: hogarId,
        usuario_id: dto.usuarioId,
        categoria_id: dto.categoriaId,
        lugar_id: dto.lugarId ?? null,
        medio_pago_id: dto.medioPagoId ?? null,
        cuenta_id: dto.cuentaId ?? null,
        cuotas: await this.cuotasValidas(hogarId, dto.cuentaId, dto.cuotas),
        descripcion: dto.descripcion,
        monto_total: dto.montoTotal,
        fecha: dto.fecha,
      })
      .select()
      .single();

    throwIfError(error);
    await this.movimientos.sincronizarGasto(gastoRow);

    const items = dto.items ?? [];
    if (!items.length) {
      return { ...toGasto(gastoRow), items: [] };
    }

    const { data: itemRows, error: itemsError } = await this.supabase.client
      .from('gasto_items')
      .insert(
        items.map((item) => ({
          gasto_id: gastoRow.id,
          producto_id: item.productoId,
          cantidad: item.cantidad,
          precio_unitario: item.precioUnitario,
          calificacion: item.calificacion ?? null,
        })),
      )
      .select();

    throwIfError(itemsError);

    return { ...toGasto(gastoRow), items: (itemRows ?? []).map(toGastoItem) };
  }

  // Flujo rapido: registrar un gasto de un solo monto (sin desglose de
  // productos) con su comprobante, para no tener que pasar por el
  // formulario completo de Mercado. Usado por /gastos/rapido.
  async crearRapido(
    hogarId: string,
    input: CrearGastoRapidoInput,
    file: Express.Multer.File,
  ): Promise<GastoConItems> {
    await this.validarReferencias(hogarId, input);
    const { data: gastoRow, error } = await this.supabase.client
      .from('gastos')
      .insert({
        hogar_id: hogarId,
        usuario_id: input.usuarioId,
        categoria_id: input.categoriaId,
        cuenta_id: input.cuentaId ?? null,
        descripcion: input.descripcion,
        monto_total: input.montoTotal,
        fecha: input.fecha,
      })
      .select()
      .single();
    throwIfError(error);
    await this.movimientos.sincronizarGasto(gastoRow);

    const path = `gasto-${gastoRow.id}/${Date.now()}-${file.originalname}`;
    const { error: uploadError } = await this.supabase.client.storage
      .from(BUCKET_COMPROBANTES)
      .upload(path, file.buffer, { contentType: file.mimetype });
    throwIfError(uploadError);

    const { data: actualizado, error: updateError } = await this.supabase.client
      .from('gastos')
      .update({ url_comprobante: path })
      .eq('id', gastoRow.id)
      .select()
      .single();
    throwIfError(updateError);

    return { ...toGasto(actualizado), items: [] };
  }

  async update(hogarId: string, id: string, dto: UpdateGastoDto): Promise<GastoConItems> {
    await this.validarReferencias(hogarId, dto);
    const patch: Record<string, unknown> = {};
    if (dto.usuarioId !== undefined) patch['usuario_id'] = dto.usuarioId;
    if (dto.categoriaId !== undefined) patch['categoria_id'] = dto.categoriaId;
    if (dto.lugarId !== undefined) patch['lugar_id'] = dto.lugarId;
    if (dto.medioPagoId !== undefined) patch['medio_pago_id'] = dto.medioPagoId;
    if (dto.cuentaId !== undefined) patch['cuenta_id'] = dto.cuentaId;
    if (dto.cuotas !== undefined || dto.cuentaId !== undefined) {
      const previo = await this.buscarDelHogar(hogarId, id);
      const actual = dto.cuentaId !== undefined ? dto.cuentaId : (previo.cuenta_id as string | null);
      patch['cuotas'] = await this.cuotasValidas(hogarId, actual, dto.cuotas ?? previo.cuotas);
    }
    if (dto.descripcion !== undefined) patch['descripcion'] = dto.descripcion;
    if (dto.montoTotal !== undefined) patch['monto_total'] = dto.montoTotal;
    if (dto.fecha !== undefined) patch['fecha'] = dto.fecha;

    const { data: gastoRow, error } = await this.supabase.client
      .from('gastos')
      .update(patch)
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .select()
      .maybeSingle();

    throwIfError(error);
    if (!gastoRow) throw new NotFoundException('Gasto no encontrado');
    if (dto.cuentaId !== undefined || dto.montoTotal !== undefined || dto.fecha !== undefined) {
      await this.movimientos.sincronizarGasto(gastoRow);
    }

    // Si vienen items, reemplazan por completo los existentes.
    if (dto.items !== undefined) {
      const { error: deleteError } = await this.supabase.client
        .from('gasto_items')
        .delete()
        .eq('gasto_id', id);
      throwIfError(deleteError);

      if (dto.items.length) {
        const { error: insertError } = await this.supabase.client.from('gasto_items').insert(
          dto.items.map((item) => ({
            gasto_id: id,
            producto_id: item.productoId,
            cantidad: item.cantidad,
            precio_unitario: item.precioUnitario,
            calificacion: item.calificacion ?? null,
          })),
        );
        throwIfError(insertError);
      }
    }

    const itemsByGasto = await this.fetchItemsAgrupados([id]);
    return { ...toGasto(gastoRow), items: itemsByGasto.get(id) ?? [] };
  }

  async remove(hogarId: string, id: string): Promise<void> {
    await this.buscarDelHogar(hogarId, id);

    const { error: itemsError } = await this.supabase.client
      .from('gasto_items')
      .delete()
      .eq('gasto_id', id);
    throwIfError(itemsError);

    await this.movimientos.eliminarDe('gasto_id', id);

    const { error } = await this.supabase.client.from('gastos').delete().eq('id', id);
    throwIfError(error);
  }

  private async buscarDelHogar(hogarId: string, id: string) {
    const { data, error } = await this.supabase.client
      .from('gastos')
      .select('*')
      .eq('id', id)
      .eq('hogar_id', hogarId)
      .maybeSingle();
    throwIfError(error);
    if (!data) throw new NotFoundException('Gasto no encontrado');
    return data;
  }

  private async validarReferencias(hogarId: string, dto: UpdateGastoDto): Promise<void> {
    await asegurarDelHogar(this.supabase.client, hogarId, {
      usuarios: [dto.usuarioId],
      categorias: [dto.categoriaId],
      lugares: [dto.lugarId],
      medios_pago: [dto.medioPagoId],
      cuentas: [dto.cuentaId],
      productos: (dto.items ?? []).map((item) => item.productoId),
    });
  }

  // url_comprobante se guarda como la ruta dentro del bucket privado
  // (no es una URL usable directo); aca se cambia por una URL firmada
  // de corta duracion para que el front pueda mostrar "Ver comprobante".
  private async withSignedUrls(gastos: GastoConItems[]): Promise<GastoConItems[]> {
    const paths = gastos.map((g) => g.urlComprobante).filter((p): p is string => !!p);
    if (!paths.length) return gastos;

    const { data, error } = await this.supabase.client.storage
      .from(BUCKET_COMPROBANTES)
      .createSignedUrls(paths, 3600);
    if (error || !data) return gastos;

    const urlPorPath = new Map(data.map((d) => [d.path, d.signedUrl]));
    return gastos.map((g) =>
      g.urlComprobante && urlPorPath.get(g.urlComprobante)
        ? { ...g, urlComprobante: urlPorPath.get(g.urlComprobante)! }
        : g,
    );
  }

  private async fetchItemsAgrupados(gastoIds: string[]) {
    const { data, error } = await this.supabase.client
      .from('gasto_items')
      .select('*')
      .in('gasto_id', gastoIds);
    throwIfError(error);

    const map = new Map<string, ReturnType<typeof toGastoItem>[]>();
    for (const row of data ?? []) {
      const item = toGastoItem(row);
      const lista = map.get(item.gastoId) ?? [];
      lista.push(item);
      map.set(item.gastoId, lista);
    }
    return map;
  }
}
