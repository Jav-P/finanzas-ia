import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { DetectadoEntradaDto, MovimientoDetectado } from '@finanzas-ia/shared-types';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { ES_APP_NATIVA } from './config';
import { interpretarGasto, interpretarIngreso } from './interpretar-banco';

interface NotificacionCruda {
  id: string;
  paquete: string;
  titulo: string;
  texto: string;
  momento: number;
}

interface PluginBanco {
  estado(): Promise<{ concedido: boolean }>;
  abrirAjustes(): Promise<void>;
  abrirAjustesApp(): Promise<void>;
  configurar(o: { paquetes: string[] }): Promise<void>;
  pendientes(): Promise<{ items: NotificacionCruda[] }>;
  quitar(o: { ids: string[] }): Promise<void>;
  apps(): Promise<{ apps: AppInstalada[] }>;
  addListener(evento: 'notificacion', fn: () => void): Promise<PluginListenerHandle>;
}

export interface AppInstalada {
  paquete: string;
  nombre: string;
}

// Lo que se vio en el celular, solo para revisar si se esta entendiendo bien. Nunca sale del celular.
export interface RevisionLocal {
  id: string;
  cuando: number;
  app: string;
  titulo: string;
  texto: string;
  resultado: string; // "Gasto de $50.000 en Exito", "Ingreso de $100.000 de Maria" o "No es un gasto ni un ingreso"
}

const CLAVE_APPS = 'finanzas-ia.apps-banco';
const CLAVE_REVISION = 'finanzas-ia.revision-banco';
const MAX_REVISION = 15;

const PALABRAS_BANCO =
  /bancolombia|davivienda|daviplata|nequi|bbva|bogot|occidente|colpatria|scotia|lulo|\bnu\b|nubank|falabella|banco|bank|itau|av\s?villas|popular|caja social|agrario|pibank|rappipay|movii|dale|tpaga|tuya|rappi\s?card|credito|tarjeta/i;

// Lectura de las notificaciones del banco (solo app de Android). Todo se interpreta en el celular.
@Injectable({ providedIn: 'root' })
export class NotificacionesBancoService {
  private readonly api = inject(ApiService);
  private readonly plugin = ES_APP_NATIVA && Capacitor.getPlatform() === 'android' ? registerPlugin<PluginBanco>('NotificacionesBanco') : null;

  readonly disponible = this.plugin !== null;
  readonly permiso = signal(false);
  readonly apps = signal<AppInstalada[]>(this.leer<AppInstalada[]>(CLAVE_APPS, []));
  readonly porConfirmar = signal<MovimientoDetectado[]>([]);
  readonly revision = signal<RevisionLocal[]>(this.leer<RevisionLocal[]>(CLAVE_REVISION, []));
  readonly error = signal<string | null>(null);

  private iniciado = false;
  private procesando = false;
  private pendienteOtraVuelta = false;

  private leer<T>(clave: string, defecto: T): T {
    try {
      return JSON.parse(localStorage.getItem(clave) ?? '') as T;
    } catch {
      return defecto;
    }
  }

  // Arranca la lectura (sesion iniciada con hogar). Se puede llamar muchas veces.
  async iniciar(): Promise<void> {
    if (!this.plugin) return;
    if (!this.iniciado) {
      this.iniciado = true;
      await this.plugin.addListener('notificacion', () => void this.procesar());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.refrescar();
      });
    }
    await this.refrescar();
  }

  async refrescar(): Promise<void> {
    if (!this.plugin) return;
    await this.leerPermiso();
    await this.plugin.configurar({ paquetes: this.apps().map((a) => a.paquete) }).catch(() => undefined);
    await this.procesar();
    await this.cargarPorConfirmar();
  }

  async leerPermiso(): Promise<void> {
    if (!this.plugin) return;
    this.permiso.set((await this.plugin.estado().catch(() => ({ concedido: false }))).concedido);
  }

  abrirAjustes() {
    return this.plugin?.abrirAjustes();
  }

  abrirAjustesApp() {
    return this.plugin?.abrirAjustesApp();
  }

  async appsInstaladas(): Promise<(AppInstalada & { sugerida: boolean })[]> {
    if (!this.plugin) return [];
    const { apps } = await this.plugin.apps();
    return apps
      .map((a) => ({ ...a, sugerida: PALABRAS_BANCO.test(a.nombre) }))
      .sort((a, b) => Number(b.sugerida) - Number(a.sugerida) || a.nombre.localeCompare(b.nombre));
  }

  async guardarApps(apps: AppInstalada[]): Promise<void> {
    this.apps.set(apps);
    localStorage.setItem(CLAVE_APPS, JSON.stringify(apps));
    await this.plugin?.configurar({ paquetes: apps.map((a) => a.paquete) });
  }

  borrarRevision(): void {
    this.revision.set([]);
    localStorage.removeItem(CLAVE_REVISION);
  }

  private anotarRevision(r: RevisionLocal): void {
    // Una notificacion que se reintenta (sin conexion) no se repite en la lista.
    if (this.revision().some((x) => x.id === r.id)) return;
    const lista = [r, ...this.revision()].slice(0, MAX_REVISION);
    this.revision.set(lista);
    localStorage.setItem(CLAVE_REVISION, JSON.stringify(lista));
  }

  async cargarPorConfirmar(): Promise<void> {
    try {
      this.porConfirmar.set(await firstValueFrom(this.api.detectados(true)));
    } catch {
      // Sin conexion: se queda lo que ya se veia.
    }
  }

  // Interpreta lo capturado y manda al servidor SOLO los datos del gasto. Lo que no se pudo enviar
  // (sin conexion) se queda en la cola del celular para el siguiente intento.
  async procesar(): Promise<void> {
    if (!this.plugin) return;
    if (this.procesando) {
      this.pendienteOtraVuelta = true;
      return;
    }
    this.procesando = true;
    try {
      do {
        this.pendienteOtraVuelta = false;
        await this.unaVuelta();
      } while (this.pendienteOtraVuelta);
    } finally {
      this.procesando = false;
    }
  }

  private async unaVuelta(): Promise<void> {
    if (!this.plugin) return;
    const { items } = await this.plugin.pendientes();
    if (!items.length) return;
    const nombres = new Map(this.apps().map((a) => [a.paquete, a.nombre]));
    const aEnviar: { entrada: DetectadoEntradaDto; id: string }[] = [];
    const descartables: string[] = [];

    for (const n of items) {
      const g = interpretarGasto(n.titulo, n.texto);
      const ing = g ? null : interpretarIngreso(n.titulo, n.texto);
      const app = nombres.get(n.paquete) ?? n.paquete;
      // En la app de mensajes todos los SMS llegan por la misma app: el remitente (el titulo) es el origen real.
      const origen = /messag|\bmms\b|\bsms\b/i.test(n.paquete) && n.titulo?.trim() ? n.titulo.trim().slice(0, 60) : app;
      this.anotarRevision({
        id: n.id,
        cuando: n.momento,
        app,
        titulo: n.titulo,
        texto: n.texto,
        resultado: g
          ? `Gasto de ${g.monto.toLocaleString('es-CO')}${g.comercio ? ' en ' + g.comercio : ''}${g.ultimos4 ? ' · tarjeta ' + g.ultimos4 : ''}`
          : ing
            ? `Ingreso de ${ing.monto.toLocaleString('es-CO')}${ing.origen ? ' de ' + ing.origen : ''}${ing.ultimos4 ? ' · cuenta ' + ing.ultimos4 : ''}`
            : 'No es un gasto ni un ingreso',
      });
      if (ing) {
        aEnviar.push({
          id: n.id,
          entrada: {
            idOrigen: n.id,
            tipo: 'ingreso',
            monto: ing.monto,
            moneda: ing.moneda,
            comercio: ing.origen,
            ultimos4: ing.ultimos4,
            banco: origen,
            ocurridoEn: new Date(n.momento).toISOString(),
          },
        });
        continue;
      }
      if (!g) {
        descartables.push(n.id);
        continue;
      }
      aEnviar.push({
        id: n.id,
        entrada: {
          idOrigen: n.id,
          monto: g.monto,
          moneda: g.moneda,
          comercio: g.comercio,
          ultimos4: g.ultimos4,
          banco: origen,
          ocurridoEn: new Date(n.momento).toISOString(),
        },
      });
    }

    // Lo que no es un gasto ni un ingreso se borra de inmediato: no hay motivo para guardarlo.
    if (descartables.length) await this.plugin.quitar({ ids: descartables });

    for (let i = 0; i < aEnviar.length; i += 50) {
      const lote = aEnviar.slice(i, i + 50);
      try {
        await firstValueFrom(this.api.registrarDetectados(lote.map((l) => l.entrada)));
        await this.plugin.quitar({ ids: lote.map((l) => l.id) });
        this.error.set(null);
      } catch {
        this.error.set('No se pudieron enviar algunos gastos; se reintentará solo.');
        return;
      }
    }
    if (aEnviar.length) await this.cargarPorConfirmar();
  }
}
