import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-login',
  imports: [
    FormsModule,
    RouterLink,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
  ],
  templateUrl: './login.html',
})
export class Login {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected email = '';
  protected password = '';
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly mostrarPassword = signal(false);

  async ingresar(): Promise<void> {
    if (!this.email || !this.password) return;

    this.cargando.set(true);
    this.error.set(null);
    try {
      await this.session.iniciarSesion(this.email, this.password);
      this.router.navigateByUrl('/hoy');
    } catch (err) {
      this.error.set(mensajeDeLogin(err));
    } finally {
      this.cargando.set(false);
    }
  }
}

// Distingue "no hay conexion" de "datos incorrectos" para que el aviso sirva.
function mensajeDeLogin(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.';
    if (err.status === 401 || err.status === 400) return 'Correo o contraseña incorrectos.';
    if (err.status === 429) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
    return 'No se pudo iniciar sesión. Inténtalo de nuevo.';
  }
  return err instanceof Error ? err.message : 'No se pudo iniciar sesión';
}
