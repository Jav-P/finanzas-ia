import { Injectable, inject } from '@angular/core';
import { HttpContext, HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable, concat, filter, of, tap } from 'rxjs';
import { CARGA } from './carga-contexto';
import { API_URL, ES_APP_NATIVA } from './config';

// Cache en memoria de las lecturas (GET) para que volver a una pantalla se
// vea al instante: se muestra lo ultimo que se supo y, en paralelo, se pide
// la version fresca, que reemplaza a la anterior. Cualquier escritura
// exitosa (POST/PUT/PATCH/DELETE) vacia el cache para no mostrar datos viejos
// despues de guardar algo.
//
// En la app de Android el cache tambien se guarda en el dispositivo, asi que al
// abrirla se ve al instante lo ultimo que se supo (sin animacion de carga) y se
// actualiza por detras. En la web queda solo en memoria (equipos compartidos).
// El cache persistente se borra en cualquier cambio de sesion (login, logout).
const EDAD_MAXIMA_MS = 24 * 60 * 60_000; // se muestra y de todas formas se refresca
const SIN_CACHE = ['/auth/', '/usuarios/yo', '/hogares', '/detectados', '/push/'];
const CLAVE_ALMACEN = 'finanzas-ia.cache';
const TOPE_ALMACEN = 1_500_000; // caracteres

interface Entrada {
  respuesta: HttpResponse<unknown>;
  guardadaEn: number;
}

@Injectable({ providedIn: 'root' })
export class CacheHttp {
  private readonly entradas = new Map<string, Entrada>();
  // Sube con cada limpieza: una respuesta que salio antes de una escritura
  // no se guarda (ya podria estar vieja).
  private generacion = 0;
  private timerGuardado: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    if (ES_APP_NATIVA) this.cargarAlmacen();
  }

  get version(): number {
    return this.generacion;
  }

  leer(clave: string): HttpResponse<unknown> | null {
    const e = this.entradas.get(clave);
    if (!e) return null;
    if (Date.now() - e.guardadaEn > EDAD_MAXIMA_MS) {
      this.entradas.delete(clave);
      return null;
    }
    // Copia: las pantallas a veces ordenan o modifican la lista recibida.
    return e.respuesta.clone({ body: structuredClone(e.respuesta.body) });
  }

  guardar(clave: string, respuesta: HttpResponse<unknown>, generacion: number): void {
    if (generacion !== this.generacion || !respuesta.ok) return;
    this.entradas.set(clave, { respuesta, guardadaEn: Date.now() });
    this.programarGuardado();
  }

  limpiar(): void {
    this.generacion++;
    this.entradas.clear();
    if (ES_APP_NATIVA) {
      if (this.timerGuardado) clearTimeout(this.timerGuardado);
      this.timerGuardado = null;
      try { localStorage.removeItem(CLAVE_ALMACEN); } catch { /* sin almacenamiento */ }
    }
  }

  private cargarAlmacen(): void {
    try {
      const crudo = localStorage.getItem(CLAVE_ALMACEN);
      if (!crudo) return;
      const datos = JSON.parse(crudo) as Record<string, { b: unknown; t: number }>;
      for (const [clave, e] of Object.entries(datos)) {
        this.entradas.set(clave, { respuesta: new HttpResponse({ body: e.b, status: 200 }), guardadaEn: e.t });
      }
    } catch {
      /* cache danado: se ignora */
    }
  }

  private programarGuardado(): void {
    if (!ES_APP_NATIVA || this.timerGuardado) return;
    this.timerGuardado = setTimeout(() => {
      this.timerGuardado = null;
      try {
        const lista = [...this.entradas.entries()].sort((a, b) => b[1].guardadaEn - a[1].guardadaEn);
        const salida: Record<string, { b: unknown; t: number }> = {};
        let tamano = 0;
        for (const [clave, e] of lista) {
          const largo = JSON.stringify(e.respuesta.body).length;
          if (tamano + largo > TOPE_ALMACEN) continue;
          tamano += largo;
          salida[clave] = { b: e.respuesta.body, t: e.guardadaEn };
        }
        localStorage.setItem(CLAVE_ALMACEN, JSON.stringify(salida));
      } catch {
        /* sin espacio o sin almacenamiento: queda solo en memoria */
      }
    }, 1500);
  }
}

export const cacheInterceptor: HttpInterceptorFn = (req, next) => {
  const cache = inject(CacheHttp);
  const esApi = req.url.startsWith(API_URL);

  if (!esApi || req.method !== 'GET') {
    return next(req).pipe(
      tap((e) => {
        // generar-instancias casi nunca cambia nada: la pantalla que la usa refresca por su cuenta.
        if (esApi && e instanceof HttpResponse && !req.url.endsWith('/generar-instancias') && !req.url.endsWith('/detectados') && !req.url.includes('/descartar')) cache.limpiar();
      }),
    );
  }
  // /usuarios (lista) se usa con firstValueFrom al iniciar: debe ser siempre el dato fresco.
  if (SIN_CACHE.some((p) => req.url.includes(p)) || req.url.endsWith('/usuarios')) return next(req);

  const clave = req.urlWithParams;
  const generacion = cache.version;
  const guardado = cache.leer(clave);
  // Si ya hay datos guardados que mostrar, actualizar por detras no necesita
  // ningun aviso de carga: solo cuando no hay nada que ver se muestra la animacion.
  const peticion = guardado ? req.clone({ context: new HttpContext().set(CARGA, { modo: 'ninguno' }) }) : req;
  const red$: Observable<HttpEvent<unknown>> = next(peticion).pipe(
    tap((e) => {
      if (e instanceof HttpResponse) cache.guardar(clave, e.clone({ body: structuredClone(e.body) }), generacion);
    }),
  );
  return guardado ? concat(of(guardado), red$.pipe(filter((e) => e instanceof HttpResponse))) : red$;
};
