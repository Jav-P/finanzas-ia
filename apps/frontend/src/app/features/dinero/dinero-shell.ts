import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

// "Dinero": gastos e ingresos bajo una sola pestaña.
@Component({
  selector: 'app-dinero-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <nav class="seg" aria-label="Dinero">
      <a routerLink="/dinero/gastos" routerLinkActive="on">Gastos</a>
      <a routerLink="/dinero/ingresos" routerLinkActive="on">Ingresos</a>
    </nav>
    <router-outlet />
  `,
  styleUrl: './seg.scss',
})
export class DineroShell {}
