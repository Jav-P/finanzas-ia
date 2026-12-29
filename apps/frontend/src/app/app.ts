import { Component, HostListener, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { filter } from 'rxjs';
import { SessionService } from './core/session.service';
import { NotificationService } from './core/notification.service';
import { ES_APP_NATIVA } from './core/config';
import { NotificacionesBancoService } from './core/notificaciones-banco.service';
import { PushService } from './core/push.service';
import { InvitacionAvisos } from './core/invitacion-avisos';
import { RegistrarService } from './core/registrar.service';
import { Registrar } from './features/registrar/registrar';
import { IndicadorCarga } from './core/indicador-carga';
import { Pagar } from './features/pagar/pagar';

const RUTAS_MENU_MAS = ['/analisis', '/presupuestos', '/comprobantes', '/catalogos', '/gestion', '/invitar', '/avisos', '/apariencia', '/cambiar-password'];

@Component({
  imports: [RouterModule, MatIconModule, InvitacionAvisos, Registrar, Pagar, IndicadorCarga],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly session = inject(SessionService);
  protected readonly notification = inject(NotificationService);
  protected readonly registrar = inject(RegistrarService);
  private readonly push = inject(PushService);
  private readonly bancos = inject(NotificacionesBancoService);
  protected readonly esApp = ES_APP_NATIVA;
  private readonly router = inject(Router);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly menuAbierto = signal(false);
  private readonly rutaActual = signal(this.router.url);

  @HostListener('document:keydown', ['$event'])
  protected atajo(e: KeyboardEvent): void {
    const el = e.target as HTMLElement | null;
    const escribiendo = !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
    if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !escribiendo && this.session.usuario()?.hogarId) {
      e.preventDefault();
      this.registrar.abrir();
    }
  }

  constructor() {
    effect(() => {
      const mensaje = this.notification.mensaje();
      if (mensaje) {
        this.snackBar.open(mensaje, 'Cerrar', { duration: 6000 });
        this.notification.cerrar();
      }
    });

    effect(() => {
      if (this.session.usuario()?.hogarId) {
        this.push.cargarEstado().catch(() => undefined);
        void this.bancos.iniciar().catch(() => undefined);
      }
    });

    effect(() => {
      document.body.style.overflow = this.menuAbierto() ? 'hidden' : '';
    });

    this.router.events
      .pipe(filter((evento): evento is NavigationEnd => evento instanceof NavigationEnd))
      .subscribe((evento) => {
        this.rutaActual.set(evento.urlAfterRedirects);
        this.menuAbierto.set(false);
      });
  }

  async cerrarSesion(): Promise<void> {
    this.menuAbierto.set(false);
    await this.push.olvidarDispositivo().catch(() => undefined);
    await this.session.cerrarSesion();
    this.router.navigateByUrl('/login');
  }

  protected toggleMenu(): void {
    this.menuAbierto.update((abierto) => !abierto);
  }

  protected cerrarMenu(): void {
    this.menuAbierto.set(false);
  }

  protected esRutaDelMenuMas(): boolean {
    const ruta = this.rutaActual();
    return RUTAS_MENU_MAS.some((prefijo) => ruta.startsWith(prefijo));
  }

  protected iniciales(): string {
    const nombre = this.session.usuario()?.nombre?.trim();
    if (!nombre) return '?';
    return nombre
      .split(/\s+/)
      .slice(0, 2)
      .map((parte) => parte[0]?.toUpperCase() ?? '')
      .join('');
  }
}
