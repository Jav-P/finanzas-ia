import { Component, HostListener, computed, effect, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import type { Categoria, Cuenta, GastoConItems, InstanciaConDetalle } from '@finanzas-ia/shared-types';
import { switchMap } from 'rxjs';
import { ApiService, BorradorRegistro } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { esCuentaDeDeposito, esCuentaDePago } from '../../core/cuentas-utils';
import { hoyIso } from '../../core/fechas';
import { MontoInputDirective } from '../../core/monto-input.directive';
import { NotificationService } from '../../core/notification.service';
import { RegistrarService } from '../../core/registrar.service';
import { SessionService } from '../../core/session.service';

type Vista = 'inicio' | 'form';
type Tipo = 'gasto' | 'pago' | 'ingreso';

const EJEMPLOS = ['uber 18 mil efectivo', 'pagué el arriendo', 'sueldo de Xime 4,2 millones'];
const LS_CATEGORIA = 'registro-categoria';
const LS_CUENTA = 'registro-cuenta';

// El "+" de la app: tres caminos para registrar (frase, foto del
// comprobante o formulario rapido). Siempre se confirma antes de guardar.
@Component({
  selector: 'app-registrar',
  imports: [DecimalPipe, FormsModule, MatIconModule, MontoInputDirective],
  templateUrl: './registrar.html',
  styleUrl: './registrar.scss',
})
export class Registrar {
  protected readonly reg = inject(RegistrarService);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly cambios = inject(CambiosService);
  private readonly notificacion = inject(NotificationService);

  protected readonly ejemplos = EJEMPLOS;
  protected readonly vista = signal<Vista>('inicio');
  protected frase = '';
  protected readonly interpretando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly entendi = signal<string | null>(null);

  private readonly categorias = signal<Categoria[]>([]);
  private readonly todasCuentas = signal<Cuenta[]>([]);
  protected readonly instancias = signal<InstanciaConDetalle[]>([]);
  protected readonly recientes = signal<GastoConItems[]>([]);

  // Campos del formulario de confirmacion
  protected tipo: Tipo = 'gasto';
  protected monto: number | null = null;
  protected descripcion = '';
  protected categoriaId = '';
  protected cuentaId = '';
  protected cuotas = 1;
  protected readonly opcionesCuotas = [1, 2, 3, 4, 6, 9, 12, 18, 24, 36, 48];
  protected instanciaId = '';
  protected fecha = hoyIso();

  protected readonly listaCategorias = computed(() => this.categorias());
  protected esTarjeta(): boolean {
    return (this.tipo === 'gasto' || this.tipo === 'pago') && this.todasCuentas().find((c) => c.id === this.cuentaId)?.tipo === 'tarjeta_credito';
  }

  protected readonly cuentasPago = computed(() => this.todasCuentas().filter((c) => esCuentaDePago(c) && c.moneda === 'COP'));
  protected readonly cuentasDeposito = computed(() => this.todasCuentas().filter((c) => esCuentaDeDeposito(c) && c.moneda === 'COP'));

  constructor() {
    effect(() => {
      if (this.reg.abierto()) this.alAbrir();
    });
  }

  @HostListener('document:keydown.escape')
  protected escape(): void {
    if (this.reg.abierto()) this.cerrar();
  }

  private alAbrir(): void {
    this.vista.set('inicio');
    this.cuotas = 1;
    this.frase = '';
    this.entendi.set(null);
    this.api.categorias().subscribe((c) => this.categorias.set(c));
    this.api.cuentas().subscribe((c) => this.todasCuentas.set(c));
    this.api.instanciasPorPagar().subscribe((i) => this.instancias.set(i));
    const hasta = hoyIso();
    const desde = new Date(Date.now() - 30 * 86_400_000).toLocaleDateString('en-CA');
    this.api.gastos(desde, hasta).subscribe((g) => this.recientes.set([...g].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 2)));
  }

  protected cerrar(): void {
    this.reg.cerrar();
  }

  protected irAFoto(): void {
    this.cerrar();
    this.router.navigateByUrl('/subir-pago');
  }

  protected usarEjemplo(texto: string): void {
    this.frase = texto;
  }

  protected abrirFormulario(): void {
    this.tipo = 'gasto';
    this.monto = null;
    this.descripcion = '';
    this.instanciaId = '';
    this.fecha = hoyIso();
    this.categoriaId = localStorage.getItem(LS_CATEGORIA) ?? '';
    this.cuentaId = localStorage.getItem(LS_CUENTA) ?? '';
    this.entendi.set(null);
    this.vista.set('form');
  }

  protected interpretar(): void {
    const texto = this.frase.trim();
    if (!texto || this.interpretando()) return;
    this.interpretando.set(true);
    this.api.interpretarFrase(texto).subscribe({
      next: (b) => {
        this.interpretando.set(false);
        this.cargarBorrador(b);
        this.entendi.set(texto);
        this.vista.set('form');
      },
      error: (e) => {
        this.interpretando.set(false);
        this.notificacion.error(e?.error?.message ?? 'No pude interpretar la frase. Usa el formulario rápido.');
      },
    });
  }

  private cargarBorrador(b: BorradorRegistro): void {
    this.tipo = b.tipo ?? 'gasto';
    this.monto = b.monto;
    this.descripcion = b.descripcion;
    this.categoriaId = b.categoriaId ?? localStorage.getItem(LS_CATEGORIA) ?? '';
    this.cuentaId = b.cuentaId ?? '';
    this.instanciaId = b.instanciaId ?? '';
    this.fecha = b.fecha;
  }

  protected cambiarTipo(t: Tipo): void {
    this.tipo = t;
    if (t === 'pago' && this.instanciaId) {
      const i = this.instancias().find((x) => x.id === this.instanciaId);
      if (i && !this.monto) this.monto = i.saldoPendienteDePago;
    }
  }

  protected alElegirInstancia(): void {
    const i = this.instancias().find((x) => x.id === this.instanciaId);
    if (i) this.monto = i.saldoPendienteDePago;
  }

  protected puedeGuardar(): boolean {
    if (!this.monto || this.guardando()) return false;
    if (this.tipo === 'gasto') return !!this.categoriaId;
    if (this.tipo === 'pago') return !!this.instanciaId;
    return !!this.cuentaId;
  }

  protected guardar(): void {
    const usuario = this.session.usuario();
    if (!usuario || !this.monto || !this.puedeGuardar()) return;
    this.guardando.set(true);
    const monto = this.monto;
    const terminar = () => {
      this.guardando.set(false);
      this.cambios.notificar();
      this.cerrar();
    };
    const fallar = (e: { error?: { message?: string } }) => {
      this.guardando.set(false);
      this.notificacion.error(e?.error?.message ?? 'No se pudo guardar');
    };

    if (this.tipo === 'gasto') {
      localStorage.setItem(LS_CATEGORIA, this.categoriaId);
      if (this.cuentaId) localStorage.setItem(LS_CUENTA, this.cuentaId);
      this.api
        .crearGasto({
          usuarioId: usuario.id,
          categoriaId: this.categoriaId,
          cuentaId: this.cuentaId || null,
          cuotas: this.esTarjeta() ? this.cuotas : 1,
          descripcion: this.descripcion.trim() || 'Gasto',
          montoTotal: monto,
          fecha: this.fecha,
        })
        .subscribe({ next: terminar, error: fallar });
    } else if (this.tipo === 'pago') {
      this.api
        .registrarPago(this.instanciaId, { usuarioPagoId: usuario.id, fechaPago: this.fecha, montoPagado: monto, cuentaId: this.cuentaId || null, cuotas: this.esTarjeta() ? this.cuotas : 1 })
        .subscribe({ next: terminar, error: fallar });
    } else {
      this.api
        .crearIngreso({ usuarioId: usuario.id, descripcion: this.descripcion.trim() || 'Ingreso', monto, periodicidad: 'unica', fechaInicio: this.fecha })
        .pipe(
          switchMap((ingreso) =>
            this.api.confirmarIngreso({ ingresoId: ingreso.id, periodo: this.fecha.slice(0, 7), cuentaId: this.cuentaId, monto, fecha: this.fecha }),
          ),
        )
        .subscribe({ next: terminar, error: fallar });
    }
  }

  protected repetir(g: GastoConItems): void {
    const usuario = this.session.usuario();
    if (!usuario) return;
    this.api
      .crearGasto({
        usuarioId: usuario.id,
        categoriaId: g.categoriaId,
        cuentaId: g.cuentaId,
        medioPagoId: g.medioPagoId,
        lugarId: g.lugarId,
        descripcion: g.descripcion,
        montoTotal: g.montoTotal,
        fecha: hoyIso(),
      })
      .subscribe({
        next: () => {
          this.cambios.notificar();
          this.cerrar();
        },
        error: () => this.notificacion.error('No se pudo repetir el gasto'),
      });
  }
}
