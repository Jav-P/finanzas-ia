import { Injectable, computed, signal } from '@angular/core';

// Cuenta las peticiones en curso para mostrar que la app esta trabajando.
// Dos tipos de espera, con avisos distintos:
//  - cargar datos: barra arriba + "Cargando…" discreto (no bloquea)
//  - guardar/procesar: aviso central que bloquea ("Guardando…", "Leyendo…")
// Ambos esperan un momento antes de aparecer para no parpadear.
@Injectable({ providedIn: 'root' })
export class CargaService {
  private readonly lecturas = signal(0);
  private readonly navegando = signal(false);
  private readonly bloqueos = signal<{ id: number; texto: string }[]>([]);
  private siguienteId = 0;

  readonly barra = signal(false);
  readonly cargandoTexto = signal(false);
  readonly bloqueo = signal(false);
  // Texto del ultimo aviso que bloquea ("Guardando…" por defecto).
  readonly textoBloqueo = computed(() => this.bloqueos().at(-1)?.texto ?? 'Guardando…');

  private readonly ocupado = computed(() => this.lecturas() > 0 || this.bloqueos().length > 0 || this.navegando());
  private timers: Record<string, ReturnType<typeof setTimeout> | null> = { barra: null, texto: null, bloqueo: null };

  inicioLectura(): void {
    this.lecturas.update((n) => n + 1);
    this.actualizar();
  }

  finLectura(): void {
    this.lecturas.update((n) => Math.max(0, n - 1));
    this.actualizar();
  }

  inicioEscritura(texto = 'Guardando…'): number {
    const id = ++this.siguienteId;
    this.bloqueos.update((l) => [...l, { id, texto }]);
    this.actualizar();
    return id;
  }

  finEscritura(id: number): void {
    this.bloqueos.update((l) => l.filter((b) => b.id !== id));
    this.actualizar();
  }

  navegacion(activa: boolean): void {
    this.navegando.set(activa);
    this.actualizar();
  }

  private actualizar(): void {
    this.programar('barra', this.ocupado(), this.barra, 150);
    this.programar('texto', this.lecturas() > 0 && this.bloqueos().length === 0, this.cargandoTexto, 700);
    this.programar('bloqueo', this.bloqueos().length > 0, this.bloqueo, 400);
  }

  private programar(clave: string, activo: boolean, destino: ReturnType<typeof signal<boolean>>, espera: number): void {
    if (activo) {
      if (!destino() && !this.timers[clave]) {
        this.timers[clave] = setTimeout(() => { this.timers[clave] = null; destino.set(true); }, espera);
      }
    } else {
      if (this.timers[clave]) { clearTimeout(this.timers[clave]!); this.timers[clave] = null; }
      destino.set(false);
    }
  }
}
