import { Component, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import type { InstanciaConDetalle } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { textoVence } from '../../core/fechas';
import { MontoOculto } from '../../core/monto-oculto';
import { SessionService } from '../../core/session.service';

export type EstadoObligacion = 'vencida' | 'pendiente' | 'al_dia' | 'pagada';
type Filtro = 'todas' | 'activas' | 'vencidas' | 'pagadas';

export interface ResumenObligacion {
  id: string;
  descripcion: string;
  monto: number;
  categoria: string;
  recurrencia: string;
  activa: boolean;
  esCredito: boolean;
  variable: boolean;
  cadaMeses: number;
  responsableId: string | null;
  cuotas: number; // instancias generadas
  numeroCuotas: number | null;
  pagadas: number;
  vencidas: number;
  totalPagado: number;
  proxima: InstanciaConDetalle | null; // la cuota mas antigua sin pagar
  estado: EstadoObligacion;
}

export function resumir(todas: InstanciaConDetalle[]): ResumenObligacion[] {
  const porObligacion = new Map<string, InstanciaConDetalle[]>();
  for (const i of todas) porObligacion.set(i.obligacionId, [...(porObligacion.get(i.obligacionId) ?? []), i]);

  return [...porObligacion.values()].map((lista) => {
    lista.sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
    const o = lista[0].obligacion;
    const sinPagar = lista.filter((i) => i.estado !== 'pagado');
    // Una obligación desactivada no tiene nada pendiente ni vencido.
    const vencidas = o.activa ? sinPagar.filter((i) => i.estado === 'vencido').length : 0;
    const proxima = o.activa ? (sinPagar[0] ?? null) : null;
    const estado: EstadoObligacion = vencidas ? 'vencida' : proxima ? 'pendiente' : o.activa && o.recurrencia !== 'unica' ? 'al_dia' : 'pagada';
    return {
      id: o.id,
      descripcion: o.descripcion,
      monto: o.monto,
      categoria: lista[0].categoria?.nombre ?? '—',
      recurrencia: o.recurrencia,
      activa: o.activa,
      esCredito: !!o.banco,
      variable: o.montoVariable,
      cadaMeses: o.cadaMeses,
      responsableId: o.usuarioResponsableId,
      cuotas: lista.length,
      numeroCuotas: o.numeroCuotas,
      pagadas: lista.length - sinPagar.length,
      vencidas,
      totalPagado: lista.reduce((s, i) => s + i.totalPagado, 0),
      proxima,
      estado,
    };
  });
}

export function frecuencia(r: { recurrencia: string; cadaMeses: number }): string {
  if (r.recurrencia === 'mensual' && r.cadaMeses > 1) return `Cada ${r.cadaMeses} meses`;
  return ETIQUETA_RECURRENCIA[r.recurrencia];
}

export const ETIQUETA_RECURRENCIA: Record<string, string> = { unica: 'Única vez', mensual: 'Mensual', diaria: 'Diaria' };

@Component({
  selector: 'app-gestion',
  imports: [DecimalPipe, RouterLink, MatIconModule, MontoOculto],
  templateUrl: './gestion.html',
  styleUrl: './gestion.scss',
})
export class Gestion {
  private readonly api = inject(ApiService);
  private readonly cambios = inject(CambiosService);
  protected readonly session = inject(SessionService);

  protected readonly frecuencia = frecuencia;
  protected readonly cargando = signal(true);
  private readonly resumenes = signal<ResumenObligacion[]>([]);
  protected readonly filtro = signal<Filtro>('todas');

  protected readonly conteo = computed(() => {
    const r = this.resumenes();
    return {
      todas: r.length,
      activas: r.filter((x) => x.activa).length,
      vencidas: r.filter((x) => x.estado === 'vencida').length,
      pagadas: r.filter((x) => x.estado === 'pagada' || !x.activa).length,
    };
  });

  protected readonly lista = computed(() => {
    const f = this.filtro();
    const orden: Record<EstadoObligacion, number> = { vencida: 0, pendiente: 1, al_dia: 2, pagada: 3 };
    return this.resumenes()
      .filter((x) => f === 'todas' || (f === 'activas' && x.activa) || (f === 'vencidas' && x.estado === 'vencida') || (f === 'pagadas' && (x.estado === 'pagada' || !x.activa)))
      .sort((a, b) => orden[a.estado] - orden[b.estado] || a.descripcion.localeCompare(b.descripcion, 'es'));
  });

  constructor() {
    effect(() => {
      this.cambios.version();
      this.api.instancias().subscribe({
        next: (i) => {
          this.resumenes.set(resumir(i));
          this.cargando.set(false);
        },
        error: () => this.cargando.set(false),
      });
    });
  }

  protected quien(id: string | null): string {
    if (!id) return 'Los dos';
    return this.session.miembrosHogar().find((m) => m.id === id)?.nombre.split(' ')[0] ?? '';
  }

  protected textoEstado(r: ResumenObligacion): string {
    switch (r.estado) {
      case 'vencida': return r.vencidas === 1 ? '1 cuota vencida' : `${r.vencidas} cuotas vencidas`;
      case 'pendiente': return r.proxima ? textoVence(r.proxima.fechaVencimiento).texto : 'Pendiente';
      case 'al_dia': return 'Al día';
      default: return r.activa ? 'Pagada' : 'Terminada';
    }
  }

  protected progreso(r: ResumenObligacion): number {
    return r.numeroCuotas ? Math.min(100, Math.round((r.pagadas / r.numeroCuotas) * 100)) : 0;
  }

  protected filtrar(f: Filtro): void {
    this.filtro.set(f);
  }
}
