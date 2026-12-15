import { Route } from '@angular/router';
import { Dashboard } from './features/dashboard/dashboard';
import { Hoy } from './features/hoy/hoy';
import { Gestion } from './features/gestion/gestion';
import { GestionDetalle } from './features/gestion/gestion-detalle';
import { Pagos } from './features/pagos/pagos';
import { DineroShell } from './features/dinero/dinero-shell';
import { Divisas } from './features/divisas/divisas';
import { Terceros } from './features/terceros/terceros';
import { CuentasShell } from './features/cuentas-shell/cuentas-shell';
import { SubirPago } from './features/subir-pago/subir-pago';
import { ObligacionForm } from './features/obligaciones/obligacion-form';
import { ObligacionDetalle } from './features/obligaciones/obligacion-detalle';
import { Ingresos } from './features/ingresos/ingresos';
import { Presupuestos } from './features/presupuestos/presupuestos';
import { Gastos } from './features/gastos/gastos';
import { Catalogos } from './features/catalogos/catalogos';
import { Creditos } from './features/creditos/creditos';
import { Analisis } from './features/analisis/analisis';
import { Cuentas } from './features/cuentas/cuentas';
import { Comprobantes } from './features/comprobantes/comprobantes';
import { CambiarPassword } from './features/cambiar-password/cambiar-password';
import { Apariencia } from './features/apariencia/apariencia';
import { Avisos } from './features/avisos/avisos';
import { Login } from './features/auth/login';
import { Registro } from './features/auth/registro';
import { OlvidePassword } from './features/auth/olvide-password';
import { RestablecerPassword } from './features/auth/restablecer-password';
import { InvitacionAceptar } from './features/auth/invitacion-aceptar';
import { SinHogar } from './features/auth/sin-hogar';
import { Invitaciones } from './features/invitaciones/invitaciones';
import { authGuard, hogarGuard, soloInvitadoGuard } from './core/auth.guard';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'hoy' },
  { path: 'login', component: Login, canActivate: [soloInvitadoGuard] },
  { path: 'registro', component: Registro, canActivate: [soloInvitadoGuard] },
  { path: 'olvide-password', component: OlvidePassword, canActivate: [soloInvitadoGuard] },
  // Sin guard: el link del correo debe funcionar aunque la persona
  // tenga sesion activa en ese navegador (otro dispositivo, etc).
  { path: 'restablecer-password', component: RestablecerPassword },
  { path: 'sin-hogar', component: SinHogar, canActivate: [authGuard] },
  { path: 'invitacion/:token', component: InvitacionAceptar, canActivate: [authGuard] },
  { path: 'invitar', component: Invitaciones, canActivate: [hogarGuard] },
  { path: 'hoy', component: Hoy, canActivate: [hogarGuard] },
  { path: 'pagos', component: Pagos, canActivate: [hogarGuard] },
  {
    path: 'dinero',
    component: DineroShell,
    canActivate: [hogarGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'gastos' },
      { path: 'gastos', component: Gastos },
      { path: 'ingresos', component: Ingresos },
    ],
  },
  {
    path: 'cuentas',
    component: CuentasShell,
    canActivate: [hogarGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'lista' },
      { path: 'lista', component: Cuentas },
      { path: 'divisas', component: Divisas },
      { path: 'terceros', component: Terceros },
      { path: 'creditos', component: Creditos },
    ],
  },
  { path: 'dashboard', component: Dashboard, canActivate: [hogarGuard] },
  { path: 'subir-pago', component: SubirPago, canActivate: [hogarGuard] },
  { path: 'gestion', component: Gestion, canActivate: [hogarGuard] },
  { path: 'gestion/:id', component: GestionDetalle, canActivate: [hogarGuard] },
  { path: 'obligaciones/nueva', component: ObligacionForm, canActivate: [hogarGuard] },
  { path: 'obligaciones/:id/editar', component: ObligacionForm, canActivate: [hogarGuard] },
  { path: 'obligaciones/:id', component: ObligacionDetalle, canActivate: [hogarGuard] },
  { path: 'presupuestos', component: Presupuestos, canActivate: [hogarGuard] },
  { path: 'analisis', component: Analisis, canActivate: [hogarGuard] },
  { path: 'comprobantes', component: Comprobantes, canActivate: [hogarGuard] },
  { path: 'apariencia', component: Apariencia, canActivate: [hogarGuard] },
  { path: 'avisos', component: Avisos, canActivate: [hogarGuard] },
  { path: 'cambiar-password', component: CambiarPassword, canActivate: [hogarGuard] },
  { path: 'ingresos', redirectTo: 'dinero/ingresos' },
  { path: 'gastos', redirectTo: 'dinero/gastos' },
  { path: 'creditos', redirectTo: 'cuentas/creditos' },
  { path: 'catalogos', component: Catalogos, canActivate: [hogarGuard] },
];
