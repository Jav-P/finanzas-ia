import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Cuenta, Divisas as DivisasData, MonedaExtranjera } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { hoyIso } from '../../core/fechas';
import { MontoOculto } from '../../core/monto-oculto';
import { MontoInputDirective } from '../../core/monto-input.directive';

type Modo = 'comprar' | 'vender';

@Component({
  selector: 'app-divisas',
  imports: [FormsModule, DecimalPipe, MatIconModule, MontoOculto, MontoInputDirective],
  templateUrl: './divisas.html',
  styleUrl: './divisas.scss',
})
export class Divisas {
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly cambios = inject(CambiosService);

  protected readonly datos = signal<DivisasData | null>(null);
  protected readonly cuentas = signal<Cuenta[]>([]);
  protected readonly modo = signal<Modo | null>(null);
  protected readonly guardando = signal(false);

  protected moneda: MonedaExtranjera = 'USD';
  protected cantidad: number | null = null;
  protected tasa: number | null = null;
  protected fecha = hoyIso();
  protected cuentaCop = '';
  protected cuentaDivisa = '';
  protected sinTasa = false;

  // Edicion de la TRM de hoy (por moneda) y de la tasa de un lote.
  protected readonly editandoTasa = signal<MonedaExtranjera | null>(null);
  protected tasaHoyEdit: number | null = null;
  protected readonly editandoLote = signal<string | null>(null);
  protected tasaLoteEdit: number | null = null;

  protected readonly cuentasCop = computed(() => this.cuentas().filter((c) => c.moneda === 'COP' && ['efectivo', 'ahorros', 'bolsillo'].includes(c.tipo)));
  protected readonly cuentasDivisa = computed(() => this.cuentas().filter((c) => c.moneda === this.moneda && ['efectivo', 'ahorros', 'bolsillo'].includes(c.tipo)));
  protected readonly total = computed(() => (this.cantidad ?? 0) * (this.tasa ?? 0));
  protected readonly resultadoTotal = computed(() => (this.datos()?.resumen ?? []).reduce((s, r) => s + r.resultado, 0));

  constructor() {
    this.cargar();
  }

  private cargar(): void {
    this.api.divisas().subscribe((d) => this.datos.set(d));
    this.api.cuentas().subscribe((c) => this.cuentas.set(c));
  }

  protected tasaActual(moneda: MonedaExtranjera): number {
    return this.datos()?.resumen.find((r) => r.moneda === moneda)?.tasaActual ?? 0;
  }

  protected abrir(modo: Modo, moneda: MonedaExtranjera = 'USD'): void {
    this.modo.set(modo);
    this.elegirMoneda(moneda);
    this.cantidad = null;
    this.fecha = hoyIso();
    this.cuentaCop = '';
    this.cuentaDivisa = '';
    this.sinTasa = false;
  }

  protected elegirMoneda(m: MonedaExtranjera): void {
    this.moneda = m;
    this.tasa = Math.round(this.tasaActual(m) * 100) / 100 || null;
    this.cuentaDivisa = '';
  }

  protected guardar(): void {
    const modo = this.modo();
    const omitirTasa = modo === 'comprar' && this.sinTasa;
    if (!modo || !this.cantidad || (!this.tasa && !omitirTasa)) return;
    this.guardando.set(true);
    const base = {
      moneda: this.moneda,
      cantidad: this.cantidad,
      tasa: omitirTasa ? null : this.tasa,
      fecha: this.fecha,
    };
    const ambas = !omitirTasa && !!this.cuentaCop && !!this.cuentaDivisa;
    const falloMsg = (err: HttpErrorResponse) => {
      this.guardando.set(false);
      this.snack.open(err.error?.message ?? 'No se pudo guardar', 'OK', { duration: 5000 });
    };

    if (modo === 'comprar') {
      this.api
        .comprarDivisa({ ...base, cuentaOrigenId: ambas ? this.cuentaCop : null, cuentaDestinoId: ambas ? this.cuentaDivisa : null })
        .subscribe({ next: (d) => this.listo(d, 'Compra registrada'), error: falloMsg });
    } else {
      this.api
        .venderDivisa({ ...base, tasa: this.tasa as number, cuentaOrigenId: ambas ? this.cuentaDivisa : null, cuentaDestinoId: ambas ? this.cuentaCop : null })
        .subscribe({
          next: (r) => {
            const signo = r.resultado >= 0 ? 'Ganaste' : 'Perdiste';
            this.listo(r.divisas, `Venta registrada. ${signo} $${Math.abs(r.resultado).toLocaleString('es-CO')}`);
          },
          error: falloMsg,
        });
    }
  }

  protected editarTasaHoy(r: { moneda: MonedaExtranjera; tasaActual: number }): void {
    this.editandoTasa.set(r.moneda);
    this.tasaHoyEdit = Math.round(r.tasaActual * 100) / 100;
  }

  protected guardarTasaHoy(): void {
    const m = this.editandoTasa();
    if (!m || !this.tasaHoyEdit) return;
    this.api.fijarTasaDivisa(m, this.tasaHoyEdit).subscribe({
      next: (d) => { this.datos.set(d); this.editandoTasa.set(null); },
      error: (err: HttpErrorResponse) => this.snack.open(err.error?.message ?? 'No se pudo guardar la TRM', 'OK', { duration: 5000 }),
    });
  }

  protected usarMercado(m: MonedaExtranjera): void {
    this.api.quitarTasaDivisa(m).subscribe((d) => { this.datos.set(d); this.editandoTasa.set(null); });
  }

  protected editarLote(id: string, tasa: number | null): void {
    this.editandoLote.set(id);
    this.tasaLoteEdit = tasa;
  }

  protected guardarLote(): void {
    const id = this.editandoLote();
    if (!id || !this.tasaLoteEdit) return;
    this.api.corregirCompraDivisa(id, this.tasaLoteEdit).subscribe({
      next: (d) => { this.datos.set(d); this.editandoLote.set(null); },
      error: (err: HttpErrorResponse) => this.snack.open(err.error?.message ?? 'No se pudo guardar la TRM', 'OK', { duration: 5000 }),
    });
  }

  private listo(d: DivisasData, mensaje: string): void {
    this.guardando.set(false);
    this.modo.set(null);
    this.datos.set(d);
    this.api.cuentas().subscribe((c) => this.cuentas.set(c));
    this.cambios.notificar();
    this.snack.open(mensaje, 'OK', { duration: 4000 });
  }
}
