import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import type { Cuenta, IngresoPendiente, InstanciaConDetalle, PresupuestoResumenItem } from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { CambiosService } from '../../core/cambios.service';
import { esCuentaDeDeposito } from '../../core/cuentas-utils';
import { diasHasta, fechaLarga, nombreMesActual, periodoActual, textoVence } from '../../core/fechas';
import { MontoOculto } from '../../core/monto-oculto';
import { MontosVisibilidadService } from '../../core/montos-visibilidad.service';
import { NotificacionesBancoService } from '../../core/notificaciones-banco.service';
import { NotificationService } from '../../core/notification.service';
import { PagarService } from '../../core/pagar.service';
import { SessionService } from '../../core/session.service';

// Las cuotas del resto del mes se crean por adelantado; basta pedirlo una vez por sesion.
let instanciasGeneradas = false;

interface ItemHoy {
  clave: string;
  tipo: 'pago' | 'ingreso';
  titulo: string;
  estado: string;
  tono: 'rojo' | 'ambar' | 'verde' | 'neutro';
  detalle: string;
  instancia?: InstanciaConDetalle;
  ingreso?: IngresoPendiente;
}

// Primera pantalla: que toca hacer hoy, cuanto llevan gastado este mes y
// cuanto tienen (cuentas menos deudas).
@Component({
  selector: 'app-hoy',
  imports: [RouterLink, MatIconModule, MontoOculto],
  templateUrl: './hoy.html',
  styleUrl: './hoy.scss',
})
export class Hoy implements OnInit {
  private readonly api = inject(ApiService);
  private readonly cambios = inject(CambiosService);
  private readonly pagar = inject(PagarService);
  private readonly notificacion = inject(NotificationService);
  protected readonly session = inject(SessionService);
  protected readonly banco = inject(NotificacionesBancoService);
  protected readonly montos = inject(MontosVisibilidadService);

  protected readonly fecha = fechaLarga();
  protected readonly mes = nombreMesActual();
  protected readonly cargando = signal(true);
  private readonly instancias = signal<InstanciaConDetalle[]>([]);
  private readonly ingresos = signal<IngresoPendiente[]>([]);
  private readonly cuentas = signal<Cuenta[]>([]);
  protected readonly presupuestos = signal<PresupuestoResumenItem[]>([]);

  protected readonly primerNombre = computed(() => (this.session.usuario()?.nombre ?? '').split(' ')[0]);

  protected readonly paraHoy = computed<ItemHoy[]>(() => {
    const pagos: ItemHoy[] = this.instancias()
      .filter((i) => diasHasta(i.fechaVencimiento) <= 1)
      .map((i) => {
        const v = textoVence(i.fechaVencimiento);
        return {
          clave: i.id,
          tipo: 'pago' as const,
          titulo: i.obligacion.descripcion,
          estado: v.texto,
          tono: v.tono,
          detalle: `$${Math.round(i.saldoPendienteDePago).toLocaleString('es-CO')}`,
          instancia: i,
        };
      });
    const entradas: ItemHoy[] = this.ingresos().map((g) => ({
      clave: `${g.ingresoId}|${g.periodo}`,
      tipo: 'ingreso' as const,
      titulo: g.descripcion,
      estado: diasHasta(g.fechaEsperada) < 0 ? 'Esperado' : 'Esperado hoy',
      tono: 'verde' as const,
      detalle: `$${Math.round(g.monto).toLocaleString('es-CO')}`,
      ingreso: g,
    }));
    const orden = (x: ItemHoy) => (x.instancia ? x.instancia.fechaVencimiento : (x.ingreso?.fechaEsperada ?? ''));
    return [...pagos, ...entradas].sort((a, b) => orden(a).localeCompare(orden(b)));
  });

  protected readonly visibles = computed(() => this.paraHoy().slice(0, 4));
  // Todo lo pendiente del mes (y lo vencido de antes) que no esta ya en "Para hoy".
  protected readonly pendientesMes = computed(() => {
    const mes = periodoActual();
    const vistos = new Set(this.visibles().map((v) => v.clave));
    return this.instancias()
      .filter((i) => (i.fechaVencimiento.startsWith(mes) || diasHasta(i.fechaVencimiento) < 0) && !vistos.has(i.id))
      .sort((a, b) => a.fechaVencimiento.localeCompare(b.fechaVencimiento))
      .map((i) => ({ instancia: i, vence: textoVence(i.fechaVencimiento) }));
  });
  protected readonly totalPendientesMes = computed(() => this.pendientesMes().reduce((s, p) => s + p.instancia.saldoPendienteDePago, 0));

  protected pagarInstancia(i: InstanciaConDetalle): void {
    this.pagar.abrir(i);
  }

  protected readonly faltanMes = computed(() => {
    const mes = periodoActual();
    const vistos = new Set(this.visibles().map((v) => v.clave));
    return this.instancias().filter((i) => i.fechaVencimiento.startsWith(mes) && !vistos.has(i.id)).length;
  });
  protected readonly porPagarMes = computed(() => {
    const mes = periodoActual();
    return this.instancias().filter((i) => i.fechaVencimiento.startsWith(mes)).reduce((s, i) => s + i.saldoPendienteDePago, 0);
  });

  protected readonly cuantosPorPagarMes = computed(() => {
    const mes = periodoActual();
    return this.instancias().filter((i) => i.fechaVencimiento.startsWith(mes) && i.saldoPendienteDePago > 0).length;
  });

  protected readonly gastado = computed(() => this.presupuestos().reduce((s, p) => s + p.gastado, 0));
  protected readonly presupuestado = computed(() => this.presupuestos().reduce((s, p) => s + p.presupuestado, 0));
  protected readonly pctMes = computed(() => (this.presupuestado() > 0 ? Math.min(100, Math.round((this.gastado() / this.presupuestado()) * 100)) : 0));
  protected readonly categorias = computed(() =>
    this.presupuestos()
      .filter((p) => p.presupuestado > 0)
      .map((p) => ({ nombre: p.categoriaNombre, pct: Math.round((p.gastado / p.presupuestado) * 100) }))
      .sort((a, b) => b.pct - a.pct)
      .slice(0, 3),
  );

  constructor() {
    effect(() => {
      this.cambios.version();
      this.cargar();
    });
  }

  ngOnInit(): void {
    // la carga la dispara el effect del constructor
  }

  private cargar(): void {
    void this.banco.cargarPorConfirmar();
    const traer = () =>
      this.api.instanciasPorPagar().subscribe({
        next: (i) => {
          this.instancias.set(i);
          this.cargando.set(false);
        },
        error: () => this.cargando.set(false),
      });
    // La lista se muestra de inmediato. Generar las cuotas pendientes puede
    // tardar y casi nunca crea nada nuevo: corre aparte y solo se vuelve a
    // pedir la lista si de verdad cambio algo.
    traer();
    if (!instanciasGeneradas) {
      instanciasGeneradas = true;
      this.api.generarInstanciasPendientes().subscribe({
        next: (r) => {
          if (r.instanciasCreadas > 0 || (r.instanciasAjustadas ?? 0) > 0) traer();
        },
        error: () => undefined,
      });
    }
    this.api.ingresosPendientes().subscribe((g) => this.ingresos.set(g));
    this.api.cuentas().subscribe((c) => this.cuentas.set(c));
    this.api.presupuestosResumen(periodoActual()).subscribe((p) => this.presupuestos.set(p));
  }

  protected pagarItem(item: ItemHoy): void {
    if (item.instancia) this.pagar.abrir(item.instancia);
  }

  protected llego(item: ItemHoy): void {
    const g = item.ingreso;
    const cuenta = this.cuentas().find((c) => esCuentaDeDeposito(c) && c.moneda === 'COP');
    if (!g || !cuenta) {
      this.notificacion.error('Crea primero una cuenta en pesos para recibir el ingreso');
      return;
    }
    this.api
      .confirmarIngreso({ ingresoId: g.ingresoId, periodo: g.periodo, cuentaId: cuenta.id, monto: g.monto, fecha: g.fechaEsperada })
      .subscribe({
        next: () => this.cambios.notificar(),
        error: () => this.notificacion.error('No se pudo confirmar el ingreso'),
      });
  }
}
