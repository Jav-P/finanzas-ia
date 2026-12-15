import { Component, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import type { Cuenta } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { esCuentaDePago } from '../../core/cuentas-utils';
import { hoyIso } from '../../core/fechas';
import { MontoInputDirective } from '../../core/monto-input.directive';
import { NotificationService } from '../../core/notification.service';
import { PagarService } from '../../core/pagar.service';
import { SessionService } from '../../core/session.service';

// Hoja para marcar una obligacion como pagada: monto, cuenta de la que
// salio la plata y, si se quiere, la foto del comprobante.
@Component({
  selector: 'app-pagar',
  imports: [DecimalPipe, FormsModule, MatIconModule, MontoInputDirective],
  template: `
    @if (pagar.instancia(); as i) {
      <div class="hoja-fondo" (click)="cerrar()" (keydown.escape)="cerrar()">
        <div class="hoja" role="dialog" aria-modal="true" aria-labelledby="h-pagar" (click)="$event.stopPropagation()">
          <div class="asa" aria-hidden="true"></div>
          <div class="hoja-cab">
            <h2 id="h-pagar">Pagar</h2>
            <button type="button" class="icono-btn" aria-label="Cerrar" (click)="cerrar()"><mat-icon>close</mat-icon></button>
          </div>

          <div class="resumen">
            <strong>{{ i.obligacion.descripcion }}</strong>
            <span>
              Vence el {{ i.fechaVencimiento }} ·
              @if (i.obligacion.montoVariable) { estimado {{ i.monto | number: '1.0-0' }} (valor variable) } @else { faltan {{ i.saldoPendienteDePago | number: '1.0-0' }} }
            </span>
          </div>

          <div class="campo">
            <label for="monto-pago">{{ i.obligacion.montoVariable ? 'Valor real de la factura' : 'Monto pagado' }}</label>
            <input id="monto-pago" appMonto inputmode="numeric" [(ngModel)]="monto" name="monto" />
          </div>

          <div class="campo">
            <label for="cuenta-pago">Pagaste desde</label>
            <select id="cuenta-pago" [(ngModel)]="cuentaId" name="cuenta">
              <option value="">Sin cuenta (no descuenta saldo)</option>
              @for (c of cuentas(); track c.id) {
                <option [value]="c.id">{{ c.nombre }}</option>
              }
            </select>
          </div>

          @if (esTarjeta()) {
            <div class="campo">
              <label for="cuotas-pago">¿En cuántas cuotas?</label>
              <select id="cuotas-pago" [(ngModel)]="cuotas" name="cuotas">
                @for (n of opcionesCuotas; track n) {
                  <option [ngValue]="n">{{ n === 1 ? 'De contado (1 cuota)' : n + ' cuotas' }}</option>
                }
              </select>
              @if (cuotas > 1 && monto) {
                <small class="nota">≈ {{ monto / cuotas | number: '1.0-0' }} por cuota, en cada corte de la tarjeta.</small>
              }
            </div>
          }

          <div class="campo">
            <span class="etiqueta">Comprobante (opcional)</span>
            <label class="foto">
              <mat-icon>photo_camera</mat-icon>
              <span>{{ archivo()?.name ?? 'Tomar o elegir una foto' }}</span>
              <input type="file" accept="image/*,application/pdf" (change)="elegirArchivo($event)" hidden />
            </label>
          </div>

          <button type="button" class="boton-grande" [disabled]="guardando() || !monto" (click)="guardar()">
            <mat-icon>check</mat-icon>{{ guardando() ? 'Guardando…' : 'Marcar como pagado' }}
          </button>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .resumen { display: flex; flex-direction: column; gap: 2px; padding: 12px 14px; border-radius: 14px; background: var(--tint-violet); }
      .resumen span { color: var(--text-dim); font-size: 0.85rem; }
      .foto { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 14px; border-radius: 14px; border: 1.5px dashed var(--line-strong); color: var(--text-dim); cursor: pointer; }
      .nota { color: var(--text-dim); font-size: 0.8rem; }
      .foto span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    `,
  ],
})
export class Pagar {
  protected readonly pagar = inject(PagarService);
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly cambios = inject(CambiosService);
  private readonly notificacion = inject(NotificationService);

  protected monto: number | null = null;
  protected cuentaId = '';
  protected cuotas = 1;
  protected readonly opcionesCuotas = [1, 2, 3, 4, 6, 9, 12, 18, 24, 36, 48];
  protected readonly archivo = signal<File | null>(null);
  protected readonly guardando = signal(false);
  private readonly todasCuentas = signal<Cuenta[]>([]);
  protected readonly cuentas = computed(() => this.todasCuentas().filter((c) => esCuentaDePago(c) && c.moneda === 'COP'));

  constructor() {
    effect(() => {
      const i = this.pagar.instancia();
      if (!i) return;
      this.monto = i.saldoPendienteDePago;
      this.cuentaId = '';
      this.cuotas = 1;
      this.archivo.set(null);
      this.api.cuentas().subscribe((c) => this.todasCuentas.set(c));
    });
  }

  protected esTarjeta(): boolean {
    return this.todasCuentas().find((c) => c.id === this.cuentaId)?.tipo === 'tarjeta_credito';
  }

  protected elegirArchivo(e: Event): void {
    this.archivo.set((e.target as HTMLInputElement).files?.[0] ?? null);
  }

  protected cerrar(): void {
    this.pagar.cerrar();
  }

  protected guardar(): void {
    const i = this.pagar.instancia();
    const usuario = this.session.usuario();
    if (!i || !usuario || !this.monto) return;
    this.guardando.set(true);
    this.api
      .registrarPago(i.id, { usuarioPagoId: usuario.id, fechaPago: hoyIso(), montoPagado: this.monto, cuentaId: this.cuentaId || null, cuotas: this.esTarjeta() ? this.cuotas : 1 }, this.archivo())
      .subscribe({
        next: () => {
          this.guardando.set(false);
          this.pagar.cerrar();
          this.cambios.notificar();
        },
        error: (e) => {
          this.guardando.set(false);
          this.notificacion.error(e?.error?.message ?? 'No se pudo registrar el pago');
        },
      });
  }
}
