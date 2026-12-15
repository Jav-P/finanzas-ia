import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class RegistrarService {
  readonly abierto = signal(false);

  abrir(): void {
    this.abierto.set(true);
  }

  cerrar(): void {
    this.abierto.set(false);
  }
}
