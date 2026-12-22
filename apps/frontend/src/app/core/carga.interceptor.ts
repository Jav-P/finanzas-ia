import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { CARGA } from './carga-contexto';
import { CargaService } from './carga.service';

export const cargaInterceptor: HttpInterceptorFn = (req, next) => {
  const opcion = req.context.get(CARGA);
  if (opcion.modo === 'ninguno') return next(req);

  const carga = inject(CargaService);
  if (req.method === 'GET') {
    carga.inicioLectura();
    return next(req).pipe(finalize(() => carga.finLectura()));
  }
  const id = carga.inicioEscritura(opcion.texto);
  return next(req).pipe(finalize(() => carga.finEscritura(id)));
};
