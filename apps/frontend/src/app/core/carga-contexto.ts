import { HttpContext, HttpContextToken } from '@angular/common/http';

// Cada peticion puede decir como se muestra su espera:
// - lecturas (GET): barra arriba y "Cargando…" discreto, sin bloquear.
// - escrituras: aviso central que bloquea, "Guardando…" por defecto.
// - 'ninguno': trabajo de fondo (renovar sesion, generar cuotas); no se muestra nada.
export interface OpcionCarga {
  modo: 'auto' | 'ninguno';
  texto?: string; // texto del aviso que bloquea, si es una escritura
}

export const CARGA = new HttpContextToken<OpcionCarga>(() => ({ modo: 'auto' }));

export const enSegundoPlano = () => new HttpContext().set(CARGA, { modo: 'ninguno' });
export const conTexto = (texto: string) => new HttpContext().set(CARGA, { modo: 'auto', texto });
