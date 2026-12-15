import { Injectable, signal } from '@angular/core';

export type Tema = 'claro' | 'oscuro' | 'auto';

// El tema se guarda por dispositivo: cada persona del hogar puede elegir el suyo.
@Injectable({ providedIn: 'root' })
export class TemaService {
  readonly tema = signal<Tema>(this.leer());

  elegir(tema: Tema): void {
    this.tema.set(tema);
    try {
      if (tema === 'auto') localStorage.removeItem('tema');
      else localStorage.setItem('tema', tema);
    } catch {
      // sin almacenamiento: el cambio vale solo para esta visita
    }
    const raiz = document.documentElement;
    if (tema === 'auto') raiz.removeAttribute('data-tema');
    else raiz.setAttribute('data-tema', tema);
  }

  private leer(): Tema {
    try {
      const guardado = localStorage.getItem('tema');
      return guardado === 'claro' || guardado === 'oscuro' ? guardado : 'auto';
    } catch {
      return 'auto';
    }
  }
}
