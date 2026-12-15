import { Component, inject } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { CargaService } from './carga.service';

// Barra fina arriba mientras algo carga y, al guardar, un aviso al
// centro que ademas evita tocar dos veces.
@Component({
  selector: 'app-indicador-carga',
  template: `
    @if (carga.barra()) {
      <div class="barra" role="progressbar" aria-label="Cargando"><span></span></div>
    }
    @if (carga.bloqueo()) {
      <div class="bloqueo" role="status" aria-live="polite">
        <div class="caja"><span class="rueda"></span><b>Guardando…</b></div>
      </div>
    }
  `,
  styles: `
    .barra { position: fixed; top: 0; left: 0; right: 0; height: 3px; z-index: 3000; overflow: hidden; background: var(--tint-violet); }
    .barra span { position: absolute; top: 0; bottom: 0; width: 40%; background: linear-gradient(90deg, var(--violet), var(--magenta)); animation: corre 1.1s ease-in-out infinite; }
    @keyframes corre { 0% { left: -40%; } 100% { left: 100%; } }
    .bloqueo { position: fixed; inset: 0; z-index: 2900; display: flex; align-items: center; justify-content: center; background: var(--scrim); }
    .caja { display: flex; align-items: center; gap: 12px; padding: 14px 22px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line-strong); box-shadow: 0 12px 40px var(--shadow); color: var(--text); }
    .rueda { width: 22px; height: 22px; border-radius: 50%; border: 3px solid var(--tint-violet); border-top-color: var(--violet); animation: gira 0.8s linear infinite; }
    @keyframes gira { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .barra span, .rueda { animation-duration: 3s; } }
  `,
})
export class IndicadorCarga {
  protected readonly carga = inject(CargaService);

  constructor() {
    inject(Router).events.subscribe((e) => {
      if (e instanceof NavigationStart) this.carga.navegacion(true);
      else if (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError) this.carga.navegacion(false);
    });
  }
}
