import { Injectable } from '@nestjs/common';
import type { TarjetaCiclo } from '@finanzas-ia/shared-types';
import { CuentasService } from './cuentas.service';
import { SupabaseService } from '../supabase/supabase.service';
import { proyectarCobros } from './cobros-tarjeta';
import { hoyColombia } from '../common/period';

// Dado un dia del mes (1-28, ver check de la columna), la proxima vez
// que cae ese dia desde hoy (incluyendo hoy mismo).
export function proximaFechaDelMes(dia: number, hoy: string): string {
  const [anio, mes, diaHoy] = hoy.split('-').map(Number);
  if (diaHoy <= dia) {
    return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
  }
  const fecha = new Date(Date.UTC(anio, mes, dia)); // mes (sin -1) = siguiente mes
  return fecha.toISOString().slice(0, 10);
}

@Injectable()
export class TarjetasService {
  constructor(
    private readonly cuentas: CuentasService,
    private readonly supabase: SupabaseService,
  ) {}

  async ciclos(hogarId: string): Promise<TarjetaCiclo[]> {
    const cuentas = await this.cuentas.findByHogar(hogarId);
    const hoy = hoyColombia();

    const tarjetas = cuentas.filter((c) => c.tipo === 'tarjeta_credito');
    // Una compra a 60 cuotas puede venir de hace 5 anios.
    const desde = new Date(Date.now() - 62 * 31 * 86_400_000).toLocaleDateString('en-CA');
    const { data: gastos } = tarjetas.length
      ? await this.supabase.client
          .from('gastos')
          .select('cuenta_id, fecha, monto_total, cuotas')
          .eq('hogar_id', hogarId)
          .in('cuenta_id', tarjetas.map((t) => t.id))
          .gte('fecha', desde)
      : { data: [] as any[] };

    const { data: pagos } = tarjetas.length
      ? await this.supabase.client
          .from('pagos')
          .select('cuenta_id, fecha_pago, monto_pagado, cuotas')
          .in('cuenta_id', tarjetas.map((t) => t.id))
          .gte('fecha_pago', desde)
      : { data: [] as any[] };

    return tarjetas.map((c) => ({
        cuentaId: c.id,
        cupoTotal: c.cupoTotal,
        cupoDisponible: c.cupoTotal != null ? c.cupoTotal - c.saldo : null,
        proximaFechaCorte: c.diaCorte != null ? proximaFechaDelMes(c.diaCorte, hoy) : null,
        proximaFechaPago: c.diaPago != null ? proximaFechaDelMes(c.diaPago, hoy) : null,
        cobros:
          c.diaCorte != null
            ? proyectarCobros(
                (gastos ?? [])
                  .filter((g: any) => g.cuenta_id === c.id)
                  .map((g: any) => ({ fecha: g.fecha, montoTotal: Number(g.monto_total), cuotas: g.cuotas ?? 1 }))
                  .concat(
                    (pagos ?? [])
                      .filter((p: any) => p.cuenta_id === c.id)
                      .map((p: any) => ({ fecha: p.fecha_pago, montoTotal: Number(p.monto_pagado), cuotas: p.cuotas ?? 1 })),
                  ),
                c.diaCorte,
                hoy,
              )
            : [],
      }));
  }
}
