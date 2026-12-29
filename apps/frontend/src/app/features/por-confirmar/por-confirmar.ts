import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import type { Categoria, Cuenta, MovimientoDetectado } from '@finanzas-ia/shared-types';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { MontoOculto } from '../../core/monto-oculto';
import { NotificacionesBancoService } from '../../core/notificaciones-banco.service';
import { NotificationService } from '../../core/notification.service';

const CLAVE_CATEGORIAS = 'finanzas-ia.categoria-por-comercio';

interface Borrador {
  categoriaId: string;
  cuentaId: string;
}

// Gastos que llegaron de las notificaciones del banco: se revisan y se registran con un toque.
@Component({
  selector: 'app-por-confirmar',
  imports: [FormsModule, RouterLink, MatIconModule, MontoOculto],
  template: `
    <section class="pc">
      <h1>Por confirmar</h1>
      <p class="intro">Gastos detectados en las notificaciones de tu banco. Elige la categoría y se registran en tus gastos.</p>

      @if (cargando()) {
        <div class="esqueleto"></div>
      } @else if (!banco.porConfirmar().length) {
        <div class="vacio">
          <mat-icon>task_alt</mat-icon>
          <span>No hay gastos por confirmar.</span>
        </div>
        <a class="enlace" routerLink="/notificaciones-banco">Configurar la lectura de notificaciones</a>
      } @else {
        @for (m of banco.porConfirmar(); track m.id) {
          <article class="item">
            <header>
              <div class="quien">
                <strong>{{ m.comercio || 'Compra sin nombre' }}</strong>
                <small>{{ cuando(m) }}{{ m.banco ? ' · ' + m.banco : '' }}{{ m.ultimos4 ? ' · ·· ' + m.ultimos4 : '' }}</small>
              </div>
              <b class="mono monto"><app-monto [valor]="m.monto" />{{ m.moneda !== 'COP' ? ' ' + m.moneda : '' }}</b>
            </header>

            @if (m.moneda !== 'COP') {
              <p class="aviso">Está en {{ m.moneda }}: por ahora solo se pueden registrar pesos. Puedes descartarlo y anotarlo a mano.</p>
            }

            <label class="campo">
              <span>Categoría</span>
              <select [ngModel]="borrador(m).categoriaId" (ngModelChange)="borrador(m).categoriaId = $event" [name]="'cat' + m.id">
                <option value="">Elige una categoría…</option>
                @for (c of categorias(); track c.id) {
                  <option [value]="c.id">{{ c.nombre }}</option>
                }
              </select>
            </label>

            <label class="campo">
              <span>Cuenta</span>
              <select [ngModel]="borrador(m).cuentaId" (ngModelChange)="borrador(m).cuentaId = $event" [name]="'cta' + m.id">
                <option value="">Sin cuenta</option>
                @for (c of cuentas(); track c.id) {
                  <option [value]="c.id">{{ c.nombre }}{{ c.ultimos4 ? ' ·· ' + c.ultimos4 : '' }}</option>
                }
              </select>
            </label>

            <div class="acciones">
              <button type="button" class="primario" [disabled]="trabajando() === m.id || !borrador(m).categoriaId || m.moneda !== 'COP'" (click)="confirmar(m)">
                Registrar gasto
              </button>
              <button type="button" class="secundario" [disabled]="trabajando() === m.id" (click)="descartar(m)">Descartar</button>
            </div>
          </article>
        }
      }
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .pc { max-width: 640px; margin: 0 auto; padding: 8px 0 24px; display: flex; flex-direction: column; gap: 14px; }
      h1 { margin: 0; }
      .intro { margin: 0; color: var(--text-dim); }
      .vacio { display: flex; align-items: center; gap: 10px; padding: 16px; border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--text-dim); }
      .enlace { color: var(--violet-text); font-weight: 600; text-decoration: none; }
      .esqueleto { height: 120px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line); }
      .item { display: flex; flex-direction: column; gap: 12px; padding: 16px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line); }
      header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .quien { display: flex; flex-direction: column; min-width: 0; }
      .quien strong { overflow-wrap: anywhere; }
      small { color: var(--text-dim); }
      .monto { font-size: 1.15rem; white-space: nowrap; }
      .aviso { margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--tint-violet); color: var(--text); font-size: 0.9rem; }
      .campo { display: flex; flex-direction: column; gap: 4px; font-size: 0.85rem; color: var(--text-dim); }
      select { min-height: 48px; width: 100%; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: var(--bg); color: var(--text); font: inherit; }
      .acciones { display: flex; gap: 10px; }
      .acciones button { flex: 1; min-height: 48px; border-radius: 12px; font: inherit; font-weight: 600; cursor: pointer; }
      .primario { border: 0; background: var(--violet); color: #fff; }
      .primario:disabled { opacity: 0.45; cursor: default; }
      .secundario { border: 1px solid var(--line-strong); background: transparent; color: var(--text); }
    `,
  ],
})
export class PorConfirmar implements OnInit {
  private readonly api = inject(ApiService);
  private readonly notificacion = inject(NotificationService);
  protected readonly banco = inject(NotificacionesBancoService);

  protected readonly cargando = signal(true);
  protected readonly categorias = signal<Categoria[]>([]);
  protected readonly cuentas = signal<Cuenta[]>([]);
  protected readonly trabajando = signal<string | null>(null);
  private readonly borradores = new Map<string, Borrador>();
  private recordadas: Record<string, string> = this.leerRecordadas();

  async ngOnInit(): Promise<void> {
    try {
      const [categorias, cuentas] = await Promise.all([firstValueFrom(this.api.categorias()), firstValueFrom(this.api.cuentas()), this.banco.cargarPorConfirmar()]);
      this.categorias.set(categorias);
      this.cuentas.set(cuentas.filter((c) => c.tipo !== 'bien' && c.tipo !== 'bolsillo'));
    } catch {
      this.notificacion.error('No se pudo cargar la lista');
    } finally {
      this.cargando.set(false);
    }
  }

  protected borrador(m: MovimientoDetectado): Borrador {
    let b = this.borradores.get(m.id);
    if (!b) {
      // La categoria que ya usaron con ese comercio queda elegida de antemano.
      b = { categoriaId: this.recordadas[this.clave(m.comercio)] ?? '', cuentaId: m.cuentaId ?? '' };
      this.borradores.set(m.id, b);
    }
    return b;
  }

  protected cuando(m: MovimientoDetectado): string {
    return new Date(m.ocurridoEn).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  protected async confirmar(m: MovimientoDetectado): Promise<void> {
    const b = this.borrador(m);
    if (!b.categoriaId) return;
    this.trabajando.set(m.id);
    try {
      await firstValueFrom(this.api.confirmarDetectado(m.id, { categoriaId: b.categoriaId, cuentaId: b.cuentaId || null }));
      if (m.comercio) {
        this.recordadas[this.clave(m.comercio)] = b.categoriaId;
        localStorage.setItem(CLAVE_CATEGORIAS, JSON.stringify(this.recordadas));
      }
      await this.banco.cargarPorConfirmar();
    } catch (e) {
      this.notificacion.error(this.mensaje(e, 'No se pudo registrar el gasto'));
      await this.banco.cargarPorConfirmar();
    } finally {
      this.trabajando.set(null);
    }
  }

  protected async descartar(m: MovimientoDetectado): Promise<void> {
    this.trabajando.set(m.id);
    try {
      await firstValueFrom(this.api.descartarDetectado(m.id));
      await this.banco.cargarPorConfirmar();
    } catch (e) {
      this.notificacion.error(this.mensaje(e, 'No se pudo descartar'));
      await this.banco.cargarPorConfirmar();
    } finally {
      this.trabajando.set(null);
    }
  }

  private mensaje(e: unknown, defecto: string): string {
    const texto = e instanceof HttpErrorResponse ? (e.error as { message?: string } | null)?.message : undefined;
    return typeof texto === 'string' ? texto : defecto;
  }

  private clave(comercio: string | null): string {
    return (comercio ?? '').trim().toLowerCase();
  }

  private leerRecordadas(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem(CLAVE_CATEGORIAS) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }
}
