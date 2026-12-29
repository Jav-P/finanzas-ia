import { Component, OnInit, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ES_APP_NATIVA } from '../../core/config';
import { NotificationService } from '../../core/notification.service';
import { PushService } from '../../core/push.service';

@Component({
  selector: 'app-avisos',
  imports: [MatButtonModule, MatIconModule],
  template: `
    <section class="avisos">
      <h1>Avisos en el {{ push.dispositivo }}</h1>
      <p class="intro">Te avisamos antes de cada vencimiento, aunque la app esté cerrada.</p>

      @if (!push.soportado) {
        <div class="caja">
          <mat-icon>info</mat-icon>
          @if (push.esMovil) {
            <p>Este navegador no permite avisos. En Android usa Chrome; en iPhone, instala la app desde Compartir → Agregar a inicio.</p>
          } @else {
            <p>Este navegador no permite avisos. Usa Chrome, Edge o Firefox actualizados.</p>
          }
        </div>
      } @else if (!push.servidorListo()) {
        <div class="caja">
          <mat-icon>info</mat-icon>
          <p>Los avisos todavía no están configurados en el servidor.</p>
        </div>
      } @else if (push.bloqueado()) {
        <div class="caja">
          <mat-icon>block</mat-icon>
          <div>
            @if (esApp) {
              <p><strong>Las notificaciones están bloqueadas para la app.</strong> Android no deja pedirlas otra vez; hay que permitirlas una vez a mano:</p>
              <ol>
                <li>Abre los <strong>Ajustes</strong> del celular → <strong>Aplicaciones</strong> → <strong>Finanzas en pareja</strong>.</li>
                <li>Toca <strong>Notificaciones</strong>.</li>
                <li>Actívalas.</li>
                <li>Vuelve aquí y toca el botón de abajo.</li>
              </ol>
            } @else {
              <p><strong>Las notificaciones están bloqueadas para este sitio.</strong> El navegador no deja que la app las pida otra vez; hay que permitirlas una vez a mano:</p>
              <ol>
                <li>Toca el candado junto a la dirección (arriba en Chrome).</li>
                <li>Toca <strong>Permisos</strong> → <strong>Notificaciones</strong>.</li>
                <li>Cámbialo a <strong>Permitir</strong>.</li>
                <li>Vuelve aquí y toca el botón de abajo.</li>
              </ol>
            }
          </div>
        </div>
        <div class="acciones">
          <button mat-flat-button type="button" (click)="comprobar()">Ya lo permití, comprobar</button>
        </div>
      } @else if (push.activo()) {
        <div class="caja ok">
          <mat-icon>notifications_active</mat-icon>
          <p>Activados en este {{ push.dispositivo }}.</p>
        </div>
        <div class="acciones">
          <button mat-flat-button type="button" (click)="probar()">Enviar un aviso de prueba</button>
          <button mat-stroked-button type="button" [disabled]="push.cargando()" (click)="desactivar()">Desactivar en este {{ push.dispositivo }}</button>
        </div>
      } @else {
        <div class="caja">
          <mat-icon>notifications_off</mat-icon>
          <p>Los avisos están apagados en este {{ push.dispositivo }}.</p>
        </div>
        <div class="acciones">
          <button mat-flat-button type="button" [disabled]="push.cargando()" (click)="activar()">Activar avisos</button>
        </div>
        @if (!push.instalada && push.esMovil) {
          <p class="nota">Para que lleguen siempre, instala la app: en Chrome, menú ⋮ → Instalar aplicación.</p>
        }
      }
    </section>
  `,
  styles: [
    `
      .avisos { max-width: 560px; margin: 0 auto; padding: 24px 20px; display: flex; flex-direction: column; gap: 16px; }
      h1 { margin: 0; font-size: 28px; }
      .intro, .nota { margin: 0; color: var(--mat-sys-on-surface-variant, #5b6764); }
      .caja { display: flex; gap: 12px; align-items: flex-start; padding: 16px; border-radius: 16px; border: 1px solid rgba(128, 128, 128, 0.3); }
      .caja p { margin: 0; }
      .caja.ok { border-color: #0b6b57; }
      ol { margin: 8px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
      .acciones { display: flex; flex-direction: column; gap: 10px; }
      .acciones button { min-height: 48px; }
    `,
  ],
})
export class Avisos implements OnInit {
  protected readonly push = inject(PushService);
  protected readonly esApp = ES_APP_NATIVA;
  private readonly notification = inject(NotificationService);

  ngOnInit(): void {
    this.push.cargarEstado().catch(() => this.notification.error('No se pudo consultar el estado de los avisos'));
  }

  protected async activar(): Promise<void> {
    try {
      await this.push.activar();
      if (this.push.activo()) await this.probar();
    } catch (e) {
      this.notification.error(e instanceof Error ? e.message : 'No se pudieron activar los avisos');
    }
  }

  protected async comprobar(): Promise<void> {
    try {
      await this.push.cargarEstado();
    } catch {
      this.notification.error('No se pudo consultar el estado de los avisos');
    }
  }

  protected async desactivar(): Promise<void> {
    try {
      await this.push.desactivar();
    } catch {
      this.notification.error('No se pudieron desactivar los avisos');
    }
  }

  protected async probar(): Promise<void> {
    try {
      const r = await this.push.probar();
      if (!r.ok) this.notification.error(this.explicar(r.resultados));
    } catch {
      this.notification.error('No se pudo enviar el aviso de prueba');
    }
  }

  // Dice por que el servidor no pudo entregar el aviso de prueba.
  private explicar(resultados: { canal: string; estado: string }[]): string {
    if (!resultados.length) return 'Este dispositivo no quedó registrado en el servidor. Desactiva los avisos y vuelve a activarlos.';
    const e = resultados[0].estado;
    if (e === 'servidor-sin-firebase') return 'El servidor no tiene Firebase configurado (falta o es inválida la variable FIREBASE_SERVICE_ACCOUNT).';
    if (e === 'servidor-sin-vapid') return 'El servidor no tiene las claves de avisos del navegador configuradas.';
    if (e === 'dispositivo-desconocido') return 'Firebase no reconoce este dispositivo. Desactiva los avisos y vuelve a activarlos.';
    return `El servidor no pudo enviar el aviso (${e}). Revisa los registros del servidor.`;
  }
}
