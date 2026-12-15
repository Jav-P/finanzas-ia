import { Component, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { InstanciaConDetalle } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { PagarService } from '../../core/pagar.service';
import { SessionService } from '../../core/session.service';
import { MontoOculto } from '../../core/monto-oculto';
import { textoVence } from '../../core/fechas';
import { ETIQUETA_RECURRENCIA, resumir } from './gestion';

@Component({
  selector: 'app-gestion-detalle',
  imports: [DecimalPipe, RouterLink, MatIconModule, MontoOculto],
  templateUrl: './gestion-detalle.html',
  styleUrl: './gestion-detalle.scss',
})
export class GestionDetalle {
  private readonly api = inject(ApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly cambios = inject(CambiosService);
  private readonly pagar = inject(PagarService);
  private readonly snack = inject(MatSnackBar);
  private readonly session = inject(SessionService);

  protected readonly etiquetaRecurrencia = ETIQUETA_RECURRENCIA;
  private readonly id = this.route.snapshot.paramMap.get('id')!;
  protected readonly cargando = signal(true);
  protected readonly noExiste = signal(false);
  protected readonly cuotas = signal<InstanciaConDetalle[]>([]);

  protected readonly resumen = computed(() => resumir(this.cuotas())[0] ?? null);
  protected readonly obligacion = computed(() => this.cuotas()[0]?.obligacion ?? null);
  protected readonly pagadas = computed(() => [...this.cuotas()].filter((c) => c.estado === 'pagado').reverse());
  protected readonly porPagar = computed(() => this.cuotas().filter((c) => c.estado !== 'pagado'));
  protected readonly totalPorPagar = computed(() => this.porPagar().reduce((s, c) => s + c.saldoPendienteDePago, 0));

  constructor() {
    effect(() => {
      this.cambios.version();
      this.api.instancias().subscribe({
        next: (todas) => {
          const propias = todas.filter((i) => i.obligacionId === this.id).sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento));
          this.cuotas.set(propias);
          this.noExiste.set(!propias.length);
          this.cargando.set(false);
        },
        error: () => { this.noExiste.set(true); this.cargando.set(false); },
      });
    });
  }

  protected quien(): string {
    const id = this.obligacion()?.usuarioResponsableId;
    if (!id) return 'Los dos';
    return this.session.miembrosHogar().find((m) => m.id === id)?.nombre ?? '';
  }

  protected vence(c: InstanciaConDetalle) {
    return textoVence(c.fechaVencimiento);
  }

  protected pagarCuota(c: InstanciaConDetalle): void {
    this.pagar.abrir(c);
  }

  protected desactivar(): void {
    const o = this.obligacion();
    if (!o || !confirm(`¿Desactivar "${o.descripcion}"? Dejará de generar cuotas nuevas; el historial se conserva.`)) return;
    this.api.desactivarObligacion(o.id).subscribe(() => {
      this.snack.open('Obligación desactivada', 'OK', { duration: 3000 });
      this.cambios.notificar();
    });
  }

  protected volver(): void {
    this.router.navigateByUrl('/gestion');
  }
}
