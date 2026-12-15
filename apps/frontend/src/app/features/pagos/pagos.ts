import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import type { InstanciaConDetalle } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { diasHasta, nombreMesActual, periodoActual, textoVence } from '../../core/fechas';
import { MontoOculto } from '../../core/monto-oculto';
import { PagarService } from '../../core/pagar.service';
import { SessionService } from '../../core/session.service';

type Filtro = 'todos' | string;

interface Grupo {
  titulo: string;
  tono: 'rojo' | 'neutro';
  filas: InstanciaConDetalle[];
}

@Component({
  selector: 'app-pagos',
  imports: [RouterLink, MatIconModule, MontoOculto],
  templateUrl: './pagos.html',
  styleUrl: './pagos.scss',
})
export class Pagos {
  private readonly api = inject(ApiService);
  private readonly cambios = inject(CambiosService);
  private readonly pagar = inject(PagarService);
  protected readonly session = inject(SessionService);

  protected readonly mes = nombreMesActual();
  protected readonly cargando = signal(true);
  private readonly pendientes = signal<InstanciaConDetalle[]>([]);
  private readonly pagadas = signal<InstanciaConDetalle[]>([]);
  protected readonly filtro = signal<Filtro>('todos');
  protected readonly verPagados = signal(false);

  protected readonly yo = computed(() => this.session.usuario());
  protected readonly pareja = computed(() => this.session.miembrosHogar().find((m) => m.id !== this.yo()?.id) ?? null);

  private filtrar(lista: InstanciaConDetalle[]): InstanciaConDetalle[] {
    const f = this.filtro();
    if (f === 'todos') return lista;
    // Lo compartido (sin responsable) le toca a los dos.
    return lista.filter((i) => i.obligacion.usuarioResponsableId === f || i.obligacion.usuarioResponsableId === null);
  }

  protected readonly grupos = computed<Grupo[]>(() => {
    const todas = [...this.filtrar(this.pendientes())].sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
    const vencidos = todas.filter((i) => diasHasta(i.fechaVencimiento) < 0);
    const semana = todas.filter((i) => diasHasta(i.fechaVencimiento) >= 0 && diasHasta(i.fechaVencimiento) <= 7);
    const despues = todas.filter((i) => diasHasta(i.fechaVencimiento) > 7);
    return [
      { titulo: 'Vencidos', tono: 'rojo' as const, filas: vencidos },
      { titulo: 'Esta semana', tono: 'neutro' as const, filas: semana },
      { titulo: 'Más adelante', tono: 'neutro' as const, filas: despues },
    ].filter((g) => g.filas.length);
  });

  protected readonly pagadosMes = computed(() => this.filtrar(this.pagadas()));
  private readonly delMes = computed(() => this.filtrar(this.pendientes()).filter((i) => i.fechaVencimiento.startsWith(periodoActual())));
  protected readonly porPagar = computed(() => this.delMes().reduce((s, i) => s + i.saldoPendienteDePago, 0));
  protected readonly vencido = computed(() => this.filtrar(this.pendientes()).filter((i) => diasHasta(i.fechaVencimiento) < 0).reduce((s, i) => s + i.saldoPendienteDePago, 0));
  protected readonly totalPagado = computed(() => this.pagadosMes().reduce((s, i) => s + i.totalPagado, 0));
  protected readonly pctPagado = computed(() => {
    const t = this.porPagar() + this.totalPagado();
    return t > 0 ? Math.round((this.totalPagado() / t) * 100) : 0;
  });

  constructor() {
    effect(() => {
      this.cambios.version();
      this.cargar();
    });
  }

  private cargar(): void {
    this.api.instancias(undefined, 'pendiente').subscribe({
      next: (i) => {
        this.pendientes.set(i);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
    this.api.instancias(undefined, 'pagado').subscribe((i) => this.pagadas.set(i.filter((x) => x.fechaVencimiento.startsWith(periodoActual()))));
  }

  protected estado(i: InstanciaConDetalle) {
    return textoVence(i.fechaVencimiento);
  }

  protected dia(i: InstanciaConDetalle): string {
    return i.fechaVencimiento.slice(8);
  }

  protected mesCorto(i: InstanciaConDetalle): string {
    return new Date(i.fechaVencimiento + 'T12:00:00').toLocaleDateString('es-CO', { month: 'short' }).replace('.', '').toUpperCase();
  }

  protected quien(i: InstanciaConDetalle): string {
    const id = i.obligacion.usuarioResponsableId;
    if (!id) return 'Los dos';
    return this.session.miembrosHogar().find((m) => m.id === id)?.nombre.split(' ')[0] ?? '';
  }

  protected detalle(i: InstanciaConDetalle): string {
    const o = i.obligacion;
    if (o.recurrencia === 'mensual' && o.numeroCuotas) return `Cuota ${this.numeroCuota(i)} de ${o.numeroCuotas}`;
    return o.recurrencia === 'mensual' ? 'Mensual' : o.recurrencia === 'diaria' ? 'Diaria' : 'Única vez';
  }

  private numeroCuota(i: InstanciaConDetalle): number {
    const [ai, mi] = i.obligacion.fechaInicio.split('-').map(Number);
    const [ap, mp] = i.periodo.split('-').map(Number);
    return (ap - ai) * 12 + (mp - mi) + 1;
  }

  protected pagarFila(i: InstanciaConDetalle): void {
    this.pagar.abrir(i);
  }
}
