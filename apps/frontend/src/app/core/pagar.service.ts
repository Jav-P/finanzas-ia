import { Injectable, signal } from '@angular/core';
import type { InstanciaConDetalle } from '@finanzas-ia/shared-types';

@Injectable({ providedIn: 'root' })
export class PagarService {
  readonly instancia = signal<InstanciaConDetalle | null>(null);

  abrir(instancia: InstanciaConDetalle): void {
    this.instancia.set(instancia);
  }

  cerrar(): void {
    this.instancia.set(null);
  }
}
