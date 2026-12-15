import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-sin-hogar',
  imports: [FormsModule, MatCardModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatIconModule],
  templateUrl: './sin-hogar.html',
})
export class SinHogar {
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  protected codigo = '';
  protected readonly error = signal<string | null>(null);

  // Acepta el link completo (.../invitacion/<token> o ...?invitacion=<token>) o solo el codigo.
  unirse(): void {
    const texto = this.codigo.trim();
    const token = (/invitacion[/=]([A-Za-z0-9_-]+)/.exec(texto)?.[1] ?? texto).trim();
    if (!/^[A-Za-z0-9_-]{8,}$/.test(token)) {
      this.error.set('Ese link o código no parece válido.');
      return;
    }
    this.router.navigateByUrl(`/invitacion/${token}`);
  }

  async cerrarSesion(): Promise<void> {
    await this.session.cerrarSesion();
    this.router.navigateByUrl('/login');
  }
}
