import { Directive, ElementRef, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';

Chart.register(...registerables);

const NUMERO = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

// 1.250.000 -> "1,3 M"; 2.400.000.000 -> "2,4 mil M"; 850 -> "850".
// Asi las cifras del eje son cortas y no se montan unas sobre otras.
export function compacto(valor: number): string {
  const abs = Math.abs(valor);
  const f = (n: number) => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(n);
  if (abs >= 1e9) return `${f(valor / 1e9)} mil M`;
  if (abs >= 1e6) return `${f(valor / 1e6)} M`;
  if (abs >= 1e4) return `${f(valor / 1e3)} mil`;
  return f(valor);
}

function recortar(texto: string, max: number): string {
  return texto.length > max ? `${texto.slice(0, max - 1).trimEnd()}…` : texto;
}

function css(nombre: string, respaldo: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(nombre).trim() || respaldo;
}

// Ajusta cualquier grafica a la misma presentacion: colores del tema,
// cifras compactas, etiquetas que no se pisan y tooltips con el valor
// completo.
function mejorar(config: ChartConfiguration): ChartConfiguration {
  const texto = css('--text-dim', '#9aa3b2');
  const linea = css('--line', 'rgba(128,128,128,.2)');
  const horizontal = (config.options as { indexAxis?: string } | undefined)?.indexAxis === 'y';
  const ejeValor = horizontal ? 'x' : 'y';
  const ejeEtiqueta = horizontal ? 'y' : 'x';
  const opciones: any = config.options ?? {};
  const escalas: any = opciones.scales ?? {};

  const valor = escalas[ejeValor] ?? {};
  escalas[ejeValor] = {
    ...valor,
    ticks: { ...valor.ticks, color: texto, maxTicksLimit: 5, callback: (v: number | string) => compacto(Number(v)), font: { size: 11 } },
    grid: valor.grid?.display === false ? valor.grid : { ...valor.grid, color: linea },
  };

  const etiqueta = escalas[ejeEtiqueta] ?? {};
  escalas[ejeEtiqueta] = {
    ...etiqueta,
    ticks: {
      ...etiqueta.ticks,
      color: texto,
      autoSkip: true,
      maxRotation: 0,
      font: { size: 11 },
      ...(horizontal
        ? { callback(this: any, i: number) { return recortar(String(this.getLabelForValue(i)), 16); } }
        : {}),
    },
  };

  const plugins = opciones.plugins ?? {};
  return {
    ...config,
    options: {
      ...opciones,
      scales: escalas,
      layout: { padding: { top: 4, right: 8 }, ...opciones.layout },
      plugins: {
        ...plugins,
        legend: plugins.legend?.display === false
          ? plugins.legend
          : {
              ...plugins.legend,
              position: 'bottom',
              labels: { ...plugins.legend?.labels, color: texto, boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14, font: { size: 11 } },
            },
        tooltip: {
          ...plugins.tooltip,
          callbacks: {
            label: (ctx: any) => {
              const v = ctx.parsed[ejeValor];
              return `${ctx.dataset.label ?? ''}: ${NUMERO.format(v)}`;
            },
            ...plugins.tooltip?.callbacks,
          },
        },
      },
    },
  };
}

// Wrapper delgado sobre Chart.js: crea el chart la primera vez y en
// cada cambio de config solo actualiza data/options (evita destruir y
// recrear el canvas, que se ve feo por la animacion de entrada).
@Directive({
  selector: 'canvas[appChart]',
})
export class ChartDirective implements OnChanges, OnDestroy {
  @Input('appChart') config?: ChartConfiguration;

  private readonly el = inject<ElementRef<HTMLCanvasElement>>(ElementRef);
  private chart: Chart | null = null;

  ngOnChanges(): void {
    if (!this.config) return;
    const config = mejorar(this.config);
    this.ajustarAlto(config);

    if (this.chart) {
      this.chart.data = config.data;
      this.chart.options = config.options ?? {};
      this.chart.update();
      return;
    }

    this.chart = new Chart(this.el.nativeElement, config);
  }

  // En barras horizontales cada barra necesita su espacio: el alto crece
  // con la cantidad de filas en vez de apretarlas en una caja fija.
  private ajustarAlto(config: ChartConfiguration): void {
    const caja = this.el.nativeElement.parentElement;
    const opciones = config.options as { indexAxis?: string } | undefined;
    if (!caja || opciones?.indexAxis !== 'y') return;
    const filas = (config.data.labels ?? []).length;
    const series = config.data.datasets.length;
    caja.style.height = `${Math.max(200, filas * (series > 1 ? 56 : 44) + 70)}px`;
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }
}
