import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { AppInstalada, NotificacionesBancoService } from '../../core/notificaciones-banco.service';

type AppConSugerencia = AppInstalada & { sugerida: boolean };

// Configura la lectura de las notificaciones del banco (solo en la app de Android).
@Component({
  selector: 'app-notificaciones-banco',
  imports: [FormsModule, RouterLink, MatIconModule],
  template: `
    <section class="nb">
      <h1>Notificaciones del banco</h1>
      <p class="intro">
        La app lee las notificaciones de las apps de tus bancos <strong>solo en este celular</strong>, entiende cuánto gastaste y en qué, o qué ingreso te llegó, y te lo deja
        listo para confirmar (los ingresos además te llegan como aviso). El texto de los mensajes nunca sale del celular: al servidor solo llegan el monto, el comercio o quien envió y los últimos 4 dígitos.
      </p>

      @if (!nb.disponible) {
        <div class="caja">
          <mat-icon>smartphone</mat-icon>
          <p>Esta función solo está en la app de Android. Instálala en tu celular para usarla.</p>
        </div>
      } @else {
        <h2>1. Dar acceso</h2>
        @if (nb.permiso()) {
          <div class="caja ok"><mat-icon>check_circle</mat-icon><p>La app tiene acceso a las notificaciones.</p></div>
        } @else {
          <div class="caja">
            <mat-icon>lock</mat-icon>
            <div>
              <p>Android pide que lo actives tú, una sola vez:</p>
              <ol>
                <li>Toca <strong>Dar acceso</strong>.</li>
                <li>Busca <strong>Finanzas en pareja</strong> y actívala.</li>
                <li>Si Android dice <em>«Ajuste restringido»</em>, toca <strong>Permitir ajustes restringidos</strong> (abajo) y vuelve a intentarlo.</li>
              </ol>
            </div>
          </div>
          <div class="acciones">
            <button type="button" class="primario" (click)="nb.abrirAjustes()">Dar acceso</button>
            <button type="button" class="secundario" (click)="nb.abrirAjustesApp()">Permitir ajustes restringidos</button>
            <button type="button" class="enlace" (click)="comprobar()">Ya lo activé, comprobar</button>
          </div>
          <p class="nota">
            En «Permitir ajustes restringidos»: abre el menú <strong>⋮</strong> de arriba a la derecha y elige <strong>Permitir ajustes restringidos</strong>.
          </p>
        }

        <h2>2. Elegir las apps de tus bancos</h2>
        <p class="nota">Solo se leen las apps que marques. Las demás notificaciones no se tocan.</p>
        @if (nb.apps().length) {
          <div class="elegidas">
            @for (a of nb.apps(); track a.paquete) {
              <span class="chip"><mat-icon>account_balance</mat-icon>{{ a.nombre }}</span>
            }
          </div>
        }
        <button type="button" class="secundario" (click)="alternarLista()">{{ listando() ? 'Cerrar la lista' : nb.apps().length ? 'Cambiar apps' : 'Elegir apps' }}</button>

        @if (listando()) {
          <input class="buscar" type="search" placeholder="Buscar app…" [ngModel]="filtro()" (ngModelChange)="filtro.set($event)" name="buscar" autocomplete="off" />
          <div class="lista">
            @for (a of visibles(); track a.paquete) {
              <label class="fila">
                <input type="checkbox" [checked]="marcadas().has(a.paquete)" (change)="marcar(a, $any($event.target).checked)" />
                <span class="nombre">{{ a.nombre }}</span>
                @if (a.sugerida) {
                  <small class="sug">Banco</small>
                }
              </label>
            } @empty {
              <p class="nota">No se encontró ninguna app.</p>
            }
          </div>
          <button type="button" class="primario" [disabled]="guardando()" (click)="guardar()">Guardar selección</button>
        }

        <h2>3. Revisar que se entienda bien</h2>
        <p class="nota">
          Aquí ves, solo en este celular, las últimas notificaciones leídas y cómo se interpretaron. Si alguna no se entiende bien, bórrala después de revisarla.
        </p>
        @if (nb.error()) {
          <p class="error">{{ nb.error() }}</p>
        }
        @for (r of nb.revision(); track r.cuando + r.texto) {
          <article class="rev" [class.gasto]="!r.resultado.startsWith('No es')">
            <small>{{ r.app }} · {{ fecha(r.cuando) }}</small>
            @if (r.titulo) {
              <strong>{{ r.titulo }}</strong>
            }
            <span class="txt">{{ r.texto }}</span>
            <b class="res">{{ r.resultado }}</b>
          </article>
        } @empty {
          <p class="nota">Todavía no se ha leído ninguna notificación.</p>
        }
        @if (nb.revision().length) {
          <button type="button" class="secundario" (click)="nb.borrarRevision()">Borrar esta lista</button>
        }

        <a class="enlace" routerLink="/por-confirmar">Ver lo que está por confirmar</a>
      }
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .nb { max-width: 640px; margin: 0 auto; padding: 8px 0 28px; display: flex; flex-direction: column; gap: 12px; }
      h1 { margin: 0; }
      h2 { margin: 12px 0 0; font-size: 1.1rem; }
      .intro, .nota { margin: 0; color: var(--text-dim); }
      .nota { font-size: 0.9rem; }
      .caja { display: flex; gap: 12px; align-items: flex-start; padding: 14px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel); }
      .caja p { margin: 0; }
      .caja.ok { border-color: var(--ok); }
      ol { margin: 8px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
      .acciones { display: flex; flex-direction: column; gap: 10px; }
      button { min-height: 48px; border-radius: 12px; font: inherit; font-weight: 600; cursor: pointer; }
      .primario { border: 0; background: var(--violet); color: #fff; }
      .primario:disabled { opacity: 0.5; }
      .secundario { border: 1px solid var(--line-strong); background: transparent; color: var(--text); }
      .enlace { background: none; border: 0; color: var(--violet-text); text-decoration: none; min-height: 40px; text-align: left; }
      .elegidas { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; background: var(--tint-violet); font-size: 0.9rem; }
      .chip mat-icon { font-size: 18px; width: 18px; height: 18px; }
      .buscar { min-height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: var(--bg); color: var(--text); font: inherit; width: 100%; box-sizing: border-box; }
      .lista { max-height: 320px; overflow-y: auto; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); }
      .fila { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 12px; border-bottom: 1px solid var(--line); cursor: pointer; }
      .fila:last-child { border-bottom: 0; }
      .fila input { width: 20px; height: 20px; flex: none; }
      .nombre { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .sug { color: var(--violet-text); font-weight: 600; }
      .rev { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line); }
      .rev.gasto { border-color: var(--ok); }
      .rev .txt { overflow-wrap: anywhere; font-size: 0.9rem; }
      .res { font-size: 0.9rem; }
      .error { margin: 0; color: var(--danger); }
    `,
  ],
})
export class NotificacionesBanco implements OnInit {
  protected readonly nb = inject(NotificacionesBancoService);

  protected readonly listando = signal(false);
  protected readonly guardando = signal(false);
  protected readonly filtro = signal('');
  protected readonly todas = signal<AppConSugerencia[]>([]);
  protected readonly marcadas = signal<Set<string>>(new Set());
  protected readonly visibles = computed(() => {
    const f = this.filtro().trim().toLowerCase();
    return f ? this.todas().filter((a) => a.nombre.toLowerCase().includes(f)) : this.todas();
  });

  ngOnInit(): void {
    void this.nb.leerPermiso();
    this.marcadas.set(new Set(this.nb.apps().map((a) => a.paquete)));
  }

  protected async comprobar(): Promise<void> {
    await this.nb.refrescar();
  }

  protected async alternarLista(): Promise<void> {
    if (this.listando()) {
      this.listando.set(false);
      return;
    }
    this.todas.set(await this.nb.appsInstaladas());
    this.marcadas.set(new Set(this.nb.apps().map((a) => a.paquete)));
    this.listando.set(true);
  }

  protected marcar(a: AppInstalada, activa: boolean): void {
    const s = new Set(this.marcadas());
    if (activa) s.add(a.paquete);
    else s.delete(a.paquete);
    this.marcadas.set(s);
  }

  protected async guardar(): Promise<void> {
    this.guardando.set(true);
    try {
      const elegidas = this.todas().filter((a) => this.marcadas().has(a.paquete)).map(({ paquete, nombre }) => ({ paquete, nombre }));
      await this.nb.guardarApps(elegidas);
      this.listando.set(false);
    } finally {
      this.guardando.set(false);
    }
  }

  protected fecha(ms: number): string {
    return new Date(ms).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }
}
