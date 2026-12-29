import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { PushNotifications } from '@capacitor/push-notifications';
import { firstValueFrom } from 'rxjs';
import { API_URL, ES_APP_NATIVA } from './config';

const CLAVE_TOKEN = 'finanzas-ia.push-token';
const CLAVE_ACTIVO = 'finanzas-ia.push-celular';

interface EstadoPush {
  disponible: boolean;
  clavePublica: string | null;
  celularDisponible?: boolean;
  activado: boolean;
}

// Algunos entornos (pruebas) no traen matchMedia.
const coincide = (consulta: string): boolean => typeof window.matchMedia === 'function' && window.matchMedia(consulta).matches;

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
  private readonly router = inject(Router);

  // En la app de Android los avisos van por Firebase (FCM); en el navegador, por Web Push.
  readonly soportado = ES_APP_NATIVA || ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  readonly activo = signal(false);
  readonly servidorListo = signal(false);
  readonly bloqueado = signal(false);
  readonly cargando = signal(false);
  // En iPhone solo funciona con la app instalada; en Android basta Chrome.
  // Para hablarle al usuario en el idioma correcto: celular o computador.
  readonly esMovil =
    ES_APP_NATIVA ||
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (coincide('(pointer: coarse)') && coincide('(max-width: 900px)'));
  readonly dispositivo = this.esMovil ? 'celular' : 'computador';
  readonly instalada = ES_APP_NATIVA || coincide('(display-mode: standalone)');

  private nativoListo = false;
  private esperaToken: { ok: () => void; fallo: (e: Error) => void } | null = null;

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
    if (ES_APP_NATIVA) return this.cargarEstadoNativo();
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
    if (ES_APP_NATIVA) return this.activarNativo();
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
    if (ES_APP_NATIVA) return this.desactivarNativo();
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

  // ---- App de Android (Firebase) ----

  private async prepararNativo(): Promise<void> {
    if (this.nativoListo) return;
    this.nativoListo = true;
    await PushNotifications.createChannel({
      id: 'avisos',
      name: 'Avisos',
      description: 'Vencimientos y pagos de tu hogar',
      importance: 4,
      visibility: 1,
    }).catch(() => undefined);
    await PushNotifications.addListener('registration', async (t) => {
      try {
        await firstValueFrom(this.http.post(`${API_URL}/push/celular`, { token: t.value }));
        localStorage.setItem(CLAVE_TOKEN, t.value);
        localStorage.setItem(CLAVE_ACTIVO, '1');
        this.esperaToken?.ok();
      } catch {
        this.esperaToken?.fallo(new Error('No se pudo registrar este celular en el servidor'));
      }
      this.esperaToken = null;
    });
    await PushNotifications.addListener('registrationError', () => {
      this.esperaToken?.fallo(new Error('Este celular no pudo registrarse para los avisos (falta la configuración de Firebase en la app)'));
      this.esperaToken = null;
    });
    await PushNotifications.addListener('pushNotificationActionPerformed', (accion) => {
      const url = String((accion.notification.data as { url?: string } | undefined)?.url ?? '/');
      // Solo rutas internas de la app.
      if (url.startsWith('/') && !url.startsWith('//')) void this.router.navigateByUrl(url);
    });
  }

  // Pide el token a Firebase y lo manda al servidor. Se repite en cada arranque porque el token puede cambiar.
  private registrarToken(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const tope = setTimeout(() => {
        this.esperaToken = null;
        reject(new Error('El celular no respondió a tiempo. Revisa la conexión y vuelve a intentarlo'));
      }, 20000);
      this.esperaToken = {
        ok: () => { clearTimeout(tope); resolve(); },
        fallo: (e) => { clearTimeout(tope); reject(e); },
      };
      PushNotifications.register().catch((e: unknown) => {
        clearTimeout(tope);
        this.esperaToken = null;
        reject(e instanceof Error ? e : new Error('No se pudo registrar el celular'));
      });
    });
  }

  private async cargarEstadoNativo(): Promise<void> {
    await this.prepararNativo();
    const permiso = await PushNotifications.checkPermissions();
    this.bloqueado.set(permiso.receive === 'denied');
    const estado = await firstValueFrom(this.http.get<EstadoPush>(`${API_URL}/push/estado`));
    this.servidorListo.set(!!estado.celularDisponible);
    const activo = estado.activado && permiso.receive === 'granted' && localStorage.getItem(CLAVE_ACTIVO) === '1';
    this.activo.set(activo);
    if (activo) this.registrarToken().catch(() => undefined);
    this.invitacionVisible.set(!!estado.celularDisponible && !activo && !this.invitacionDescartada());
  }

  private async activarNativo(): Promise<void> {
    this.cargando.set(true);
    try {
      await this.prepararNativo();
      const estado = await firstValueFrom(this.http.get<EstadoPush>(`${API_URL}/push/estado`));
      if (!estado.celularDisponible) throw new Error('El servidor aún no tiene los avisos del celular configurados');
      let permiso = await PushNotifications.checkPermissions();
      if (permiso.receive !== 'granted') permiso = await PushNotifications.requestPermissions();
      this.bloqueado.set(permiso.receive === 'denied');
      if (permiso.receive !== 'granted') return;
      await this.registrarToken();
      this.activo.set(true);
      this.invitacionVisible.set(false);
    } finally {
      this.cargando.set(false);
    }
  }

  private async desactivarNativo(): Promise<void> {
    this.cargando.set(true);
    try {
      await this.olvidarDispositivo();
      this.activo.set(false);
    } finally {
      this.cargando.set(false);
    }
  }

  // Quita este celular de los avisos de la cuenta (al desactivar o cerrar sesion), para que
  // otra persona que entre en el mismo celular no reciba avisos ajenos.
  async olvidarDispositivo(): Promise<void> {
    if (!ES_APP_NATIVA) return;
    const token = localStorage.getItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_ACTIVO);
    localStorage.removeItem(CLAVE_TOKEN);
    if (token) {
      await firstValueFrom(this.http.request('DELETE', `${API_URL}/push/suscribir`, { body: { endpoint: token } })).catch(() => undefined);
    }
    await PushNotifications.unregister().catch(() => undefined);
    this.activo.set(false);
  }

  probar() {
    return firstValueFrom(this.http.post<{ ok: boolean; resultados: { canal: string; estado: string }[] }>(`${API_URL}/push/probar`, {}));
  }
}
