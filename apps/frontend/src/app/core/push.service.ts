import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from './config';

interface EstadoPush {
  disponible: boolean;
  clavePublica: string | null;
  activado: boolean;
}

function aUint8(base64Url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const crudo = atob(base64);
  const salida = new Uint8Array(new ArrayBuffer(crudo.length));
  for (let i = 0; i < crudo.length; i++) salida[i] = crudo.charCodeAt(i);
  return salida;
}

@Injectable({ providedIn: 'root' })
export class PushService {
  private readonly http = inject(HttpClient);

  readonly soportado = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  readonly activo = signal(false);
  readonly servidorListo = signal(false);
  readonly bloqueado = signal(false);
  readonly cargando = signal(false);
  // En iPhone solo funciona con la app instalada; en Android basta Chrome.
  // Para hablarle al usuario en el idioma correcto: celular o computador.
  readonly esMovil =
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (window.matchMedia('(pointer: coarse)').matches && window.matchMedia('(max-width: 900px)').matches);
  readonly dispositivo = this.esMovil ? 'celular' : 'computador';
  readonly instalada =window.matchMedia('(display-mode: standalone)').matches;

  // Invitacion en la parte de arriba de la app mientras no tengan avisos.
  // "Ahora no" la oculta 7 dias (no se vuelve a molestar cada visita).
  readonly invitacionVisible = signal(false);

  descartarInvitacion(): void {
    localStorage.setItem('avisos-descartado', String(Date.now()));
    this.invitacionVisible.set(false);
  }

  private invitacionDescartada(): boolean {
    const t = Number(localStorage.getItem('avisos-descartado') ?? 0);
    return Date.now() - t < 7 * 24 * 60 * 60 * 1000;
  }

  async cargarEstado(): Promise<void> {
    this.bloqueado.set(this.soportado && Notification.permission === 'denied');
    const estado = await firstValueFrom(this.http.get<EstadoPush>(`${API_URL}/push/estado`));
    this.servidorListo.set(estado.disponible);
    if (!this.soportado) return;
    const registro = await navigator.serviceWorker.getRegistration();
    const local = registro ? await registro.pushManager.getSubscription() : null;
    this.activo.set(estado.activado && !!local);
    this.invitacionVisible.set(estado.disponible && !this.activo() && !this.invitacionDescartada());
  }

  async activar(): Promise<void> {
    this.cargando.set(true);
    try {
      const estado = await firstValueFrom(this.http.get<EstadoPush>(`${API_URL}/push/estado`));
      if (!estado.clavePublica) throw new Error('El servidor aún no tiene los avisos configurados');
      const permiso = await Notification.requestPermission();
      this.bloqueado.set(permiso === 'denied');
      if (permiso !== 'granted') return;
      const registro = await navigator.serviceWorker.ready;
      const suscripcion =
        (await registro.pushManager.getSubscription()) ??
        (await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aUint8(estado.clavePublica) }));
      await firstValueFrom(this.http.post(`${API_URL}/push/suscribir`, suscripcion.toJSON()));
      this.activo.set(true);
      this.invitacionVisible.set(false);
    } finally {
      this.cargando.set(false);
    }
  }

  async desactivar(): Promise<void> {
    this.cargando.set(true);
    try {
      const registro = await navigator.serviceWorker.getRegistration();
      const suscripcion = registro ? await registro.pushManager.getSubscription() : null;
      if (suscripcion) {
        await firstValueFrom(this.http.request('DELETE', `${API_URL}/push/suscribir`, { body: { endpoint: suscripcion.endpoint } }));
        await suscripcion.unsubscribe();
      }
      this.activo.set(false);
    } finally {
      this.cargando.set(false);
    }
  }

  probar() {
    return firstValueFrom(this.http.post(`${API_URL}/push/probar`, {}));
  }
}
