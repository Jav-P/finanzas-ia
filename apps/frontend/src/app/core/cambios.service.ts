import { Injectable, signal } from '@angular/core';

// Aviso simple de "algo se guardo": las pantallas que lo escuchan
// vuelven a pedir sus datos (por ejemplo Hoy y Pagos despues de pagar).
@Injectable({ providedIn: 'root' })
export class CambiosService {
  readonly version = signal(0);

  notificar(): void {
    this.version.update((v) => v + 1);
  }
}
