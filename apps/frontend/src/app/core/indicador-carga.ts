import { Component, inject } from '@angular/core';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { CargaService } from './carga.service';

// Al cargar datos: barra fina arriba y una animacion financiera al centro (anillos
// entrelazados como el logo, moneda que gira y barras que suben); no bloquea nada. Al guardar o procesar: aviso al centro con un circulo que gira
// y evita tocar dos veces. Son animaciones distintas a proposito.
@Component({
  selector: 'app-indicador-carga',
  template: `
    @if (carga.barra()) {
      <div class="barra" role="progressbar" aria-label="Cargando"><span></span></div>
    }
    @if (carga.cargandoTexto()) {
      <div class="cargando" role="status" aria-live="polite" aria-label="Cargando">
        <div class="escena">
          <span class="anillo a"></span>
          <span class="anillo b"></span>
          <span class="moneda"><b>$</b></span>
          <span class="chispa s1"></span>
          <span class="chispa s2"></span>
          <span class="chispa s3"></span>
        </div>
        <div class="barras"><i></i><i></i><i></i><i></i><i></i></div>
        <p>Cargando<span class="pts"><i>.</i><i>.</i><i>.</i></span></p>
      </div>
    }
    @if (carga.bloqueo()) {
      <div class="bloqueo" role="status" aria-live="polite">
        <div class="caja"><span class="rueda"></span><b>{{ carga.textoBloqueo() }}</b></div>
      </div>
    }
  `,
  styles: `
    .barra { position: fixed; top: 0; left: 0; right: 0; height: 3px; z-index: 3000; overflow: hidden; background: var(--tint-violet); }
    .barra span { position: absolute; top: 0; bottom: 0; width: 40%; background: linear-gradient(90deg, var(--violet), var(--magenta)); animation: corre 1.1s ease-in-out infinite; }
    @keyframes corre { 0% { left: -40%; } 100% { left: 100%; } }
    /* Cargar datos: animacion central, no bloquea (se puede seguir tocando). */
    .cargando { position: fixed; inset: 0; z-index: 2950; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; pointer-events: none; background: color-mix(in srgb, var(--bg) 88%, transparent); backdrop-filter: blur(5px); -webkit-backdrop-filter: blur(5px); animation: aparece 0.35s ease-out both; }
    @keyframes aparece { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
    .escena { position: relative; width: 132px; height: 96px; }
    .anillo { position: absolute; top: 8px; width: 80px; height: 80px; border-radius: 50%; border: 6px solid transparent; box-sizing: border-box; }
    .anillo.a { left: 6px; border-color: var(--cyan) var(--cyan) transparent var(--violet); animation: une-a 2.4s ease-in-out infinite, gira 6s linear infinite; }
    .anillo.b { right: 6px; border-color: var(--magenta) var(--magenta) transparent var(--violet); animation: une-b 2.4s ease-in-out infinite, gira 6s linear infinite reverse; }
    @keyframes une-a { 0%, 100% { transform: translateX(-6px); } 50% { transform: translateX(12px); } }
    @keyframes une-b { 0%, 100% { transform: translateX(6px); } 50% { transform: translateX(-12px); } }
    .moneda { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; display: grid; place-items: center; color: #3b2a00; background: radial-gradient(circle at 32% 28%, #fff6c8 0%, #ffd34e 42%, #e0a419 100%); box-shadow: 0 0 0 3px rgba(255, 211, 78, 0.35), 0 6px 18px rgba(224, 164, 25, 0.45); animation: voltea 1.8s ease-in-out infinite; }
    .moneda b { font-family: 'Space Grotesk', sans-serif; font-size: 24px; line-height: 1; }
    @keyframes voltea { 0% { transform: rotateY(0deg); } 50% { transform: rotateY(180deg) scale(1.08); } 100% { transform: rotateY(360deg); } }
    .chispa { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: #ffd34e; opacity: 0; animation: brilla 1.8s ease-in-out infinite; }
    .chispa.s1 { left: 18px; top: 4px; }
    .chispa.s2 { right: 14px; top: 14px; animation-delay: 0.6s; }
    .chispa.s3 { left: 52%; bottom: 0; animation-delay: 1.2s; }
    @keyframes brilla { 0%, 100% { opacity: 0; transform: scale(0.4); } 50% { opacity: 1; transform: scale(1.3); } }
    .barras { display: flex; align-items: flex-end; gap: 5px; height: 26px; }
    .barras i { width: 7px; border-radius: 3px 3px 0 0; background: linear-gradient(180deg, var(--cyan), var(--violet)); animation: sube 1.2s ease-in-out infinite; }
    .barras i:nth-child(1) { animation-delay: 0s; } .barras i:nth-child(2) { animation-delay: 0.12s; } .barras i:nth-child(3) { animation-delay: 0.24s; } .barras i:nth-child(4) { animation-delay: 0.36s; } .barras i:nth-child(5) { animation-delay: 0.48s; }
    @keyframes sube { 0%, 100% { height: 6px; opacity: 0.55; } 50% { height: 26px; opacity: 1; } }
    .cargando p { margin: 0; font-size: 0.9rem; font-weight: 600; color: var(--text-dim); letter-spacing: 0.02em; }
    .pts i { font-style: normal; animation: parpadea 1.2s infinite; } .pts i:nth-child(2) { animation-delay: 0.2s; } .pts i:nth-child(3) { animation-delay: 0.4s; }
    @keyframes parpadea { 0%, 100% { opacity: 0.2; } 40% { opacity: 1; } }
    .bloqueo { position: fixed; inset: 0; z-index: 2900; display: flex; align-items: center; justify-content: center; background: var(--scrim); }
    .caja { display: flex; align-items: center; gap: 12px; padding: 14px 22px; border-radius: 16px; background: var(--panel); border: 1px solid var(--line-strong); box-shadow: 0 12px 40px var(--shadow); color: var(--text); }
    .rueda { width: 22px; height: 22px; border-radius: 50%; border: 3px solid var(--tint-violet); border-top-color: var(--violet); animation: gira 0.8s linear infinite; }
    @keyframes gira { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .barra span, .rueda, .anillo, .moneda, .chispa, .barras i, .pts i { animation-duration: 4s; } }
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
