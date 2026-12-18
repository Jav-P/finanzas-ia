import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { NotificationService } from './notification.service';
import { PushService } from './push.service';

// Franja con un boton para activar los avisos. Pedir el permiso solo
// funciona desde un toque del usuario, por eso es un boton y no algo
// automatico. Si el navegador ya los bloqueo no se puede volver a
// preguntar desde la app: se lleva a la pantalla con los pasos.
@Component({
  selector: 'app-invitacion-avisos',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (push.invitacionVisible()) {
      <div class="franja" role="region" aria-label="Avisos de vencimientos">
        <mat-icon>notifications</mat-icon>
        <div class="texto">
          <strong>Activa los avisos</strong>
          <span>Te avisamos antes de cada vencimiento.</span>
        </div>
        <button mat-flat-button type="button" [disabled]="push.cargando()" (click)="activar()">
          {{ push.bloqueado() ? 'Cómo activarlos' : 'Activar' }}
        </button>
        <button type="button" class="cerrar" aria-label="Ahora no" (click)="push.descartarInvitacion()">
          <mat-icon>close</mat-icon>
        </button>
      </div>
    }
  `,
  styles: [
    `
      .franja { display: flex; align-items: center; gap: 12px; margin: 12px 16px 0; padding: 10px 12px; border-radius: 16px; background: #2a2352; color: #ecf0f4; border: 1px solid #5b3fd0; }
      .texto { flex: 1; min-width: 0; display: flex; flex-direction: column; font-size: 14px; line-height: 1.3; }
      .texto span { color: #b9bfd0; font-size: 13px; }
      button[mat-flat-button] { min-height: 44px; white-space: nowrap; }
      .cerrar { width: 44px; height: 44px; border: 0; background: none; color: inherit; cursor: pointer; display: flex; align-items: center; justify-content: center; flex: none; }
    `,
  ],
})
export class InvitacionAvisos {
  protected readonly push = inject(PushService);
  private readonly router = inject(Router);
  private readonly notification = inject(NotificationService);

  protected async activar(): Promise<void> {
    if (this.push.bloqueado()) {
      this.router.navigateByUrl('/avisos');
      return;
    }
    try {
      await this.push.activar();
      if (this.push.activo()) await this.push.probar();
      else if (this.push.bloqueado()) this.router.navigateByUrl('/avisos');
    } catch (e) {
      this.notification.error(e instanceof Error ? e.message : 'No se pudieron activar los avisos');
    }
  }
}
