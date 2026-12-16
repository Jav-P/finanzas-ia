import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import type { Cuenta, FondoTercero, MovimientoTercero } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { esCuentaDePago } from '../../core/cuentas-utils';
import { hoyIso } from '../../core/fechas';
import { MontoOculto } from '../../core/monto-oculto';
import { MontoInputDirective } from '../../core/monto-input.directive';

@Component({
  selector: 'app-terceros',
  imports: [DecimalPipe, FormsModule, MatIconModule, MontoOculto, MontoInputDirective],
  templateUrl: './terceros.html',
  styleUrl: './terceros.scss',
})
export class Terceros {
  private readonly api = inject(ApiService);
  private readonly snack = inject(MatSnackBar);
  private readonly cambios = inject(CambiosService);

  protected readonly fondos = signal<FondoTercero[] | null>(null);
  protected readonly cuentas = signal<Cuenta[]>([]);
  protected readonly abierto = signal<string | null>(null);
  protected readonly movimientos = signal<MovimientoTercero[]>([]);
  protected readonly guardando = signal(false);
  protected readonly total = computed(() => (this.fondos() ?? []).reduce((s, f) => s + f.saldo, 0));
  protected readonly cuentasDeposito = computed(() => this.cuentas().filter((c) => esCuentaDePago(c) && c.moneda === 'COP'));

  // Formulario de fondo nuevo
  protected readonly creando = signal(false);
  protected readonly editando = signal<string | null>(null); // id del fondo que se edita
  protected nombre = '';
  protected esperado: number | null = null;
  protected diaPago: number | null = null;

  // Hoja de entrada/salida
  protected readonly hoja = signal<{ fondo: FondoTercero; tipo: 'entrada' | 'salida' } | null>(null);
  protected monto: number | null = null;
  protected fecha = hoyIso();
  protected descripcion = '';
  protected cuentaId = '';

  constructor() {
    this.cargar();
    this.api.cuentas().subscribe((c) => this.cuentas.set(c));
  }

  private cargar(): void {
    this.api.fondosTerceros().subscribe((f) => this.fondos.set(f));
  }

  private aplicar(f: FondoTercero[]): void {
    this.fondos.set(f);
    this.cambios.notificar();
    const id = this.abierto();
    if (id) this.api.movimientosTercero(id).subscribe((m) => this.movimientos.set(m));
  }

  private error(err: HttpErrorResponse): void {
    this.guardando.set(false);
    this.snack.open(err.error?.message ?? 'No se pudo guardar', 'OK', { duration: 5000 });
  }

  protected abrirEdicion(f: FondoTercero): void {
    this.editando.set(f.id);
    this.nombre = f.nombre;
    this.esperado = f.montoEsperado;
    this.diaPago = f.diaPago;
    this.creando.set(true);
  }

  protected abrirNuevo(): void {
    this.editando.set(null);
    this.nombre = '';
    this.esperado = null;
    this.diaPago = null;
    this.creando.set(true);
  }

  protected crear(): void {
    if (!this.nombre.trim()) return;
    this.guardando.set(true);
    const dto = { nombre: this.nombre, montoEsperado: this.esperado || null, diaPago: this.diaPago || null };
    const id = this.editando();
    (id ? this.api.editarFondoTercero(id, dto) : this.api.crearFondoTercero(dto)).subscribe({
      next: (f) => {
        this.guardando.set(false);
        this.creando.set(false);
        this.editando.set(null);
        this.aplicar(f);
      },
      error: (e) => this.error(e),
    });
  }

  protected alternar(f: FondoTercero): void {
    if (this.abierto() === f.id) {
      this.abierto.set(null);
      return;
    }
    this.abierto.set(f.id);
    this.movimientos.set([]);
    this.api.movimientosTercero(f.id).subscribe((m) => this.movimientos.set(m));
  }

  protected abrirHoja(fondo: FondoTercero, tipo: 'entrada' | 'salida'): void {
    this.hoja.set({ fondo, tipo });
    this.monto = tipo === 'entrada' ? fondo.montoEsperado : null;
    this.fecha = hoyIso();
    this.descripcion = '';
    this.cuentaId = '';
  }

  protected guardar(): void {
    const h = this.hoja();
    if (!h || !this.monto) return;
    this.guardando.set(true);
    this.api
      .registrarMovimientoTercero(h.fondo.id, { tipo: h.tipo, monto: this.monto, fecha: this.fecha, descripcion: this.descripcion, cuentaId: this.cuentaId || null })
      .subscribe({
        next: (f) => {
          this.guardando.set(false);
          this.hoja.set(null);
          this.aplicar(f);
        },
        error: (e) => this.error(e),
      });
  }

  protected quitarMovimiento(m: MovimientoTercero): void {
    if (!confirm('¿Eliminar este movimiento? Si movió el saldo de una cuenta, también se revierte.')) return;
    this.api.eliminarMovimientoTercero(m.id).subscribe({ next: (f) => this.aplicar(f), error: (e) => this.error(e) });
  }

  protected quitarFondo(f: FondoTercero): void {
    if (!confirm(`¿Eliminar "${f.nombre}" y todo su historial? Los saldos de tus cuentas no cambian.`)) return;
    this.api.eliminarFondoTercero(f.id).subscribe({
      next: (lista) => {
        this.abierto.set(null);
        this.aplicar(lista);
      },
      error: (e) => this.error(e),
    });
  }
}
