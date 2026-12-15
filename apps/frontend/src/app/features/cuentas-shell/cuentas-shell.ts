import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

// "Cuentas": cuentas, divisas y creditos bajo una sola pestaña.
@Component({
  selector: 'app-cuentas-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <nav class="seg" aria-label="Cuentas">
      <a routerLink="/cuentas/lista" routerLinkActive="on">Cuentas</a>
      <a routerLink="/cuentas/divisas" routerLinkActive="on">Divisas</a>
      <a routerLink="/cuentas/creditos" routerLinkActive="on">Créditos</a>
      <a routerLink="/cuentas/terceros" routerLinkActive="on">Terceros</a>
    </nav>
    <router-outlet />
  `,
  styleUrl: '../dinero/seg.scss',
})
export class CuentasShell {}
