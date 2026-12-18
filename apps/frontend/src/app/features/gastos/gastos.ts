import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { firstValueFrom } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import type {
  Categoria,
  CreateGastoItemDto,
  Cuenta,
  GastoConItems,
  HistoricoPrecioItem,
  Lugar,
  MedioPago,
  Producto,
} from '@finanzas-ia/shared-types';
import { ApiService } from '../../core/api.service';
import { SessionService } from '../../core/session.service';
import { MontoInputDirective } from '../../core/monto-input.directive';
import { dateToIso, isoToDate } from '../../core/date-utils';
import { esCuentaDePago } from '../../core/cuentas-utils';

interface ItemBorrador {
  productoNombre: string;
  cantidad: number;
  precioUnitario: number;
  calificacion: number | null;
}

@Component({
  selector: 'app-gastos',
  imports: [
    FormsModule,
    DecimalPipe,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatDatepickerModule,
    MontoInputDirective,
  ],
  templateUrl: './gastos.html',
})
export class Gastos implements OnInit {
  private readonly api = inject(ApiService);
  protected readonly session = inject(SessionService);

  protected readonly gastos = signal<GastoConItems[]>([]);
  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly lugares = signal<Lugar[]>([]);
  protected readonly mediosPago = signal<MedioPago[]>([]);
  protected readonly cuentas = signal<Cuenta[]>([]);
  protected readonly productos = signal<Producto[]>([]);
  protected readonly guardando = signal(false);
  protected readonly historico = signal<HistoricoPrecioItem[] | null>(null);
  protected readonly historicoProducto = signal<string | null>(null);

  protected descripcion = 'Mercado';
  protected categoriaId = '';
  protected lugarNombre = '';
  protected medioPagoId = '';
  protected cuentaId = '';
  protected fecha: Date | null = new Date();
  protected items: ItemBorrador[] = [];

  protected readonly editandoId = signal<string | null>(null);
  protected descripcionEdit = '';
  protected montoTotalEdit: number | null = null;
  protected fechaEdit: Date | null = null;
  protected categoriaEdit = '';

  ngOnInit(): void {
    forkJoin({
      categorias: this.api.categorias(),
      lugares: this.api.lugares(),
      mediosPago: this.api.mediosPago(),
      productos: this.api.productos(),
      cuentas: this.api.cuentas(),
    }).subscribe(({ categorias, lugares, mediosPago, productos, cuentas }) => {
      this.categorias.set(categorias);
      this.lugares.set(lugares);
      this.mediosPago.set(mediosPago);
      this.productos.set(productos);
      this.cuentas.set(cuentas.filter(esCuentaDePago));
      const mercado = categorias.find((c) => c.nombre.toLowerCase() === 'mercado');
      this.categoriaId = mercado?.id ?? categorias[0]?.id ?? '';
      this.cuentaId = cuentas.find((c) => c.tipo === 'tarjeta_credito')?.id ?? '';
    });
    this.cargarGastos();
    this.agregarItem();
  }

  nombreCategoria(categoriaId: string): string {
    return this.categorias().find((c) => c.id === categoriaId)?.nombre ?? '—';
  }

  nombreProducto(productoId: string): string {
    return this.productos().find((p) => p.id === productoId)?.nombre ?? '—';
  }

  agregarItem(): void {
    this.items.push({ productoNombre: '', cantidad: 1, precioUnitario: 0, calificacion: null });
  }

  quitarItem(index: number): void {
    this.items.splice(index, 1);
  }

  get montoTotal(): number {
    return this.items.reduce((sum, item) => sum + item.cantidad * item.precioUnitario, 0);
  }

  verHistorico(productoId: string): void {
    this.historicoProducto.set(productoId);
    this.api.historicoPrecios(productoId).subscribe((historico) => this.historico.set(historico));
  }

  async guardar(): Promise<void> {
    const usuarioId = this.session.usuario()?.id;
    const fecha = dateToIso(this.fecha);
    if (!usuarioId || !this.categoriaId || !fecha || !this.items.length) return;

    this.guardando.set(true);

    const itemsDto = await this.resolverItems();
    const lugarId = this.lugarNombre.trim() ? await this.resolverLugar(this.lugarNombre.trim()) : null;

    this.api
      .crearGasto({
        usuarioId,
        categoriaId: this.categoriaId,
        lugarId,
        medioPagoId: this.medioPagoId || null,
        cuentaId: this.cuentaId || null,
        descripcion: this.descripcion,
        montoTotal: this.montoTotal,
        fecha,
        items: itemsDto,
      })
      .subscribe(() => {
        this.guardando.set(false);
        this.lugarNombre = '';
        this.items = [];
        this.agregarItem();
        this.cargarGastos();
      });
  }

  private async resolverItems(): Promise<CreateGastoItemDto[]> {
    const dtos: CreateGastoItemDto[] = [];
    for (const item of this.items) {
      const nombre = item.productoNombre.trim();
      if (!nombre) continue;

      const productoId = await this.resolverProducto(nombre);
      dtos.push({
        productoId,
        cantidad: item.cantidad,
        precioUnitario: item.precioUnitario,
        calificacion: item.calificacion,
      });
    }
    return dtos;
  }

  private async resolverProducto(nombre: string): Promise<string> {
    const existente = this.productos().find((p) => p.nombre.toLowerCase() === nombre.toLowerCase());
    if (existente) return existente.id;

    const creado = await firstValueFrom(this.api.crearProducto({ nombre }));
    this.productos.update((lista) => [...lista, creado]);
    return creado.id;
  }

  private async resolverLugar(nombre: string): Promise<string> {
    const existente = this.lugares().find((l) => l.nombre.toLowerCase() === nombre.toLowerCase());
    if (existente) return existente.id;

    const creado = await firstValueFrom(this.api.crearLugar({ nombre }));
    this.lugares.update((lista) => [...lista, creado]);
    return creado.id;
  }

  editarGasto(gasto: GastoConItems): void {
    this.editandoId.set(gasto.id);
    this.descripcionEdit = gasto.descripcion;
    this.montoTotalEdit = gasto.montoTotal;
    this.fechaEdit = isoToDate(gasto.fecha);
    this.categoriaEdit = gasto.categoriaId;
  }

  cancelarEdicionGasto(): void {
    this.editandoId.set(null);
  }

  guardarEdicionGasto(id: string): void {
    const fecha = dateToIso(this.fechaEdit);
    if (!this.descripcionEdit || !this.montoTotalEdit || !fecha || !this.categoriaEdit) return;
    this.api
      .editarGasto(id, {
        descripcion: this.descripcionEdit,
        montoTotal: this.montoTotalEdit,
        categoriaId: this.categoriaEdit,
        fecha,
      })
      .subscribe(() => {
        this.editandoId.set(null);
        this.cargarGastos();
      });
  }

  eliminarGasto(id: string): void {
    this.api.eliminarGasto(id).subscribe(() => this.cargarGastos());
  }

  private cargarGastos(): void {
    this.api.gastos().subscribe((gastos) => this.gastos.set(gastos));
  }
}
