import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Tema, TemaService } from '../../core/tema.service';

@Component({
  selector: 'app-apariencia',
  imports: [MatIconModule],
  template: `
    <section class="apariencia">
      <h1>Apariencia</h1>
      <p class="intro">El cambio se aplica al instante, en este dispositivo.</p>
      <div class="opciones" role="radiogroup" aria-label="Tema">
        @for (o of opciones; track o.valor) {
          <button type="button" role="radio" class="opcion" [class.sel]="tema.tema() === o.valor" [attr.aria-checked]="tema.tema() === o.valor" (click)="tema.elegir(o.valor)">
            <mat-icon>{{ o.icono }}</mat-icon>
            <span class="txt"><strong>{{ o.titulo }}</strong><small>{{ o.detalle }}</small></span>
            @if (tema.tema() === o.valor) {
              <mat-icon class="check">check_circle</mat-icon>
            }
          </button>
        }
      </div>
    </section>
  `,
  styles: [
    `
      .apariencia { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
      h1 { margin: 0; }
      .intro { margin: 0; color: var(--text-dim); }
      .opciones { display: flex; flex-direction: column; gap: 10px; }
      .opcion { display: flex; align-items: center; gap: 14px; min-height: 64px; padding: 12px 16px; border-radius: 16px; border: 1px solid var(--line); background: var(--panel); color: var(--text); cursor: pointer; text-align: left; font: inherit; }
      .opcion.sel { border: 2px solid var(--violet); background: var(--tint-violet); }
      .txt { flex: 1; display: flex; flex-direction: column; }
      small { color: var(--text-dim); }
      .check { color: var(--violet-text); }
    `,
  ],
})
export class Apariencia {
  protected readonly tema = inject(TemaService);
  protected readonly opciones: { valor: Tema; titulo: string; detalle: string; icono: string }[] = [
    { valor: 'claro', titulo: 'Claro', detalle: 'Fondo crema, ideal de día', icono: 'light_mode' },
    { valor: 'oscuro', titulo: 'Oscuro', detalle: 'Descansa la vista y ahorra batería', icono: 'dark_mode' },
    { valor: 'auto', titulo: 'Automático', detalle: 'Sigue el modo del celular', icono: 'brightness_auto' },
  ];
}
