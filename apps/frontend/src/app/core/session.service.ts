import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { CompletarRegistroDto, Hogar, SesionAuth, Usuario } from '@finanzas-ia/shared-types';
import { CacheHttp } from './cache-http';
import { ApiService } from './api.service';
import { ES_APP_NATIVA } from './config';

const STORAGE_KEY = 'finanzas-ia.sesion';
// Solo en la app de Android: ultimo perfil conocido, para abrir al instante.
const PERFIL_KEY = 'finanzas-ia.perfil';

interface PerfilGuardado {
  usuario: Usuario;
  miembros: Usuario[];
  hogar: Hogar | null;
}

function leerPerfilGuardado(): PerfilGuardado | null {
  if (!ES_APP_NATIVA) return null;
  try {
    const p = JSON.parse(localStorage.getItem(PERFIL_KEY) ?? 'null') as PerfilGuardado | null;
    return p?.usuario ? p : null;
  } catch {
    return null;
  }
}
// Margen antes del vencimiento real para disparar la renovacion (y
// para decidir, al arrancar, si la sesion guardada ya esta vieja).
const MARGEN_SEGUNDOS = 60;

function leerSesionGuardada(): SesionAuth | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SesionAuth;
  } catch {
    return null;
  }
}

// El front nunca habla con Supabase directo (ni Auth ni base de datos):
// todo pasa por el backend. Esta clase reemplaza lo que antes hacia el
// SDK de supabase-js (guardar sesion, renovarla sola con un timer).
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(ApiService);
  private readonly cache = inject(CacheHttp);
  private timerRefresco: ReturnType<typeof setTimeout> | null = null;

  // undefined mientras se restaura la sesion al arrancar la app.
  readonly sesion = signal<SesionAuth | null | undefined>(undefined);
  // Fila en nuestra tabla `usuarios`. null = tiene sesion pero todavia
  // no completo el registro.
  readonly usuario = signal<Usuario | null>(null);
  // Miembros del hogar actual (incluye a quien esta logueado); vacio
  // mientras no tenga hogar.
  readonly miembrosHogar = signal<Usuario[]>([]);
  readonly hogar = signal<Hogar | null>(null);
  // true apenas se resolvio sesion + usuario por primera vez (los
  // guards de rutas esperan esto antes de decidir).
  readonly listo = signal(false);

  constructor() {
    // Se difiere al siguiente microtask: si hay una sesion guardada,
    // iniciar() dispara un HTTP request casi de inmediato (sin pasar
    // por un await real antes), y authInterceptor vuelve a pedir
    // SessionService via inject() para leer el token. Si eso pasa
    // todavia dentro del constructor, Angular lo ve como una
    // dependencia circular (NG0200) porque este servicio aun no
    // termino de construirse. Con el microtask, el constructor ya
    // devolvio el control al injector antes de que se dispare nada.
    queueMicrotask(() => this.iniciar());
  }

  private async iniciar(): Promise<void> {
    const guardada = leerSesionGuardada();
    if (!guardada) {
      this.sesion.set(null);
      this.listo.set(true);
      return;
    }

    const ahora = Math.floor(Date.now() / 1000);
    if (guardada.expiresAt - ahora < MARGEN_SEGUNDOS) {
      // Ya vencida (o a punto): intenta renovarla antes de dar por
      // buena la sesion.
      const renovada = await this.intentarRefrescar(guardada.refreshToken);
      if (!renovada) {
        this.listo.set(true);
        return;
      }
    } else {
      this.guardarSesion(guardada);
    }

    // Si ya conocemos el perfil de la ultima vez (app de Android), se abre al
    // instante con eso y se confirma por detras, sin ningun aviso de carga.
    const perfil = leerPerfilGuardado();
    if (perfil) {
      this.usuario.set(perfil.usuario);
      this.miembrosHogar.set(perfil.miembros);
      this.hogar.set(perfil.hogar);
      this.listo.set(true);
      this.refrescarUsuario(false, true).catch(() => undefined);
      return;
    }

    // Al abrir la app solo se espera al usuario (lo que deciden los guards);
    // miembros y hogar se cargan en paralelo mientras ya se pinta la pantalla.
    await this.refrescarUsuario(false);
    this.listo.set(true);
  }

  async refrescarUsuario(esperarHogar = true, silencioso = false): Promise<void> {
    const usuario = await firstValueFrom(this.api.usuarioYo(silencioso));
    this.usuario.set(usuario);
    if (!usuario) this.guardarPerfil();
    if (usuario?.hogarId) {
      const cargaHogar = Promise.all([
        firstValueFrom(this.api.usuarios(silencioso)),
        firstValueFrom(this.api.hogarActual(silencioso)),
      ]).then(([miembros, hogar]) => {
        this.miembrosHogar.set(miembros);
        this.hogar.set(hogar);
        this.guardarPerfil();
      });
      if (esperarHogar) await cargaHogar;
      else cargaHogar.catch(() => undefined);
    } else {
      this.miembrosHogar.set([]);
      this.hogar.set(null);
      this.guardarPerfil();
    }
  }

  private guardarPerfil(): void {
    if (!ES_APP_NATIVA) return;
    const usuario = this.usuario();
    try {
      if (!usuario) localStorage.removeItem(PERFIL_KEY);
      else localStorage.setItem(PERFIL_KEY, JSON.stringify({ usuario, miembros: this.miembrosHogar(), hogar: this.hogar() } satisfies PerfilGuardado));
    } catch {
      /* sin almacenamiento: se pedira de nuevo */
    }
  }

  async registrarse(email: string, password: string): Promise<void> {
    const sesion = await firstValueFrom(this.api.signup({ email, password }));
    this.guardarSesion(sesion);
    await this.refrescarUsuario();
  }

  async iniciarSesion(email: string, password: string): Promise<void> {
    const sesion = await firstValueFrom(this.api.login({ email, password }));
    this.guardarSesion(sesion);
    await this.refrescarUsuario();
  }

  async cerrarSesion(): Promise<void> {
    const actual = this.sesion();
    this.limpiarSesion();
    if (actual) {
      try {
        await firstValueFrom(this.api.logout(actual.accessToken));
      } catch {
        // Best effort: la sesion local ya se borro de todas formas.
      }
    }
  }

  async completarRegistro(dto: CompletarRegistroDto): Promise<void> {
    await firstValueFrom(this.api.completarRegistro(dto));
    await this.refrescarUsuario();
  }

  private guardarSesion(sesion: SesionAuth): void {
    this.sesion.set(sesion);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sesion));
    this.programarRefresco(sesion);
  }

  private limpiarSesion(): void {
    this.cache.limpiar();
    if (ES_APP_NATIVA) localStorage.removeItem(PERFIL_KEY);
    this.sesion.set(null);
    this.usuario.set(null);
    this.miembrosHogar.set([]);
    this.hogar.set(null);
    localStorage.removeItem(STORAGE_KEY);
    if (this.timerRefresco) {
      clearTimeout(this.timerRefresco);
      this.timerRefresco = null;
    }
  }

  private programarRefresco(sesion: SesionAuth): void {
    if (this.timerRefresco) clearTimeout(this.timerRefresco);
    const ahora = Math.floor(Date.now() / 1000);
    const esperaSegundos = Math.max(sesion.expiresAt - ahora - MARGEN_SEGUNDOS, 5);
    this.timerRefresco = setTimeout(() => this.intentarRefrescar(sesion.refreshToken), esperaSegundos * 1000);
  }

  private async intentarRefrescar(refreshToken: string): Promise<boolean> {
    try {
      const sesion = await firstValueFrom(this.api.refrescarSesion({ refreshToken }));
      this.guardarSesion(sesion);
      return true;
    } catch {
      this.limpiarSesion();
      return false;
    }
  }
}
