import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { CargaService } from './carga.service';

export const cargaInterceptor: HttpInterceptorFn = (req, next) => {
  const carga = inject(CargaService);
  const escritura = req.method !== 'GET';
  carga.inicio(escritura);
  return next(req).pipe(finalize(() => carga.fin(escritura)));
};
