import { Injectable, computed, signal } from '@angular/core';

// Cuenta las peticiones en curso para mostrar que la app esta trabajando.
// "visible" espera un momento para no parpadear con respuestas rapidas.
@Injectable({ providedIn: 'root' })
export class CargaService {
  private readonly lecturas = signal(0);
  private readonly escrituras = signal(0);
  private readonly navegando = signal(false);
  readonly barra = signal(false);
  readonly bloqueo = signal(false);

  readonly ocupado = computed(() => this.lecturas() + this.escrituras() > 0 || this.navegando());
  private timerBarra: ReturnType<typeof setTimeout> | null = null;
  private timerBloqueo: ReturnType<typeof setTimeout> | null = null;

  inicio(escritura: boolean): void {
    (escritura ? this.escrituras : this.lecturas).update((n) => n + 1);
    this.actualizar();
  }

  fin(escritura: boolean): void {
    (escritura ? this.escrituras : this.lecturas).update((n) => Math.max(0, n - 1));
    this.actualizar();
  }

  navegacion(activa: boolean): void {
    this.navegando.set(activa);
    this.actualizar();
  }

  private actualizar(): void {
    this.programar(this.ocupado(), this.barra, 'timerBarra', 150);
    this.programar(this.escrituras() > 0, this.bloqueo, 'timerBloqueo', 400);
  }

  private programar(activo: boolean, destino: ReturnType<typeof signal<boolean>>, timer: 'timerBarra' | 'timerBloqueo', espera: number): void {
    if (activo) {
      if (!destino() && !this[timer]) this[timer] = setTimeout(() => { this[timer] = null; destino.set(true); }, espera);
    } else {
      if (this[timer]) { clearTimeout(this[timer]!); this[timer] = null; }
      destino.set(false);
    }
  }
}
