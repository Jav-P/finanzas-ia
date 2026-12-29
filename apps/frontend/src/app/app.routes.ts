import { Route } from '@angular/router';
import { authGuard, hogarGuard, soloInvitadoGuard } from './core/auth.guard';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'hoy' },
  { path: 'login', loadComponent: () => import('./features/auth/login').then((m) => m.Login), canActivate: [soloInvitadoGuard] },
  { path: 'registro', loadComponent: () => import('./features/auth/registro').then((m) => m.Registro), canActivate: [soloInvitadoGuard] },
  { path: 'olvide-password', loadComponent: () => import('./features/auth/olvide-password').then((m) => m.OlvidePassword), canActivate: [soloInvitadoGuard] },
  // Sin guard: el link del correo debe funcionar aunque la persona
  // tenga sesion activa en ese navegador (otro dispositivo, etc).
  { path: 'restablecer-password', loadComponent: () => import('./features/auth/restablecer-password').then((m) => m.RestablecerPassword) },
  { path: 'sin-hogar', loadComponent: () => import('./features/auth/sin-hogar').then((m) => m.SinHogar), canActivate: [authGuard] },
  { path: 'invitacion/:token', loadComponent: () => import('./features/auth/invitacion-aceptar').then((m) => m.InvitacionAceptar), canActivate: [authGuard] },
  { path: 'invitar', loadComponent: () => import('./features/invitaciones/invitaciones').then((m) => m.Invitaciones), canActivate: [hogarGuard] },
  { path: 'hoy', loadComponent: () => import('./features/hoy/hoy').then((m) => m.Hoy), canActivate: [hogarGuard] },
  { path: 'pagos', loadComponent: () => import('./features/pagos/pagos').then((m) => m.Pagos), canActivate: [hogarGuard] },
  {
    path: 'dinero',
    loadComponent: () => import('./features/dinero/dinero-shell').then((m) => m.DineroShell),
    canActivate: [hogarGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'gastos' },
      { path: 'gastos', loadComponent: () => import('./features/gastos/gastos').then((m) => m.Gastos) },
      { path: 'ingresos', loadComponent: () => import('./features/ingresos/ingresos').then((m) => m.Ingresos) },
    ],
  },
  {
    path: 'cuentas',
    loadComponent: () => import('./features/cuentas-shell/cuentas-shell').then((m) => m.CuentasShell),
    canActivate: [hogarGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'lista' },
      { path: 'lista', loadComponent: () => import('./features/cuentas/cuentas').then((m) => m.Cuentas) },
      { path: 'divisas', loadComponent: () => import('./features/divisas/divisas').then((m) => m.Divisas) },
      { path: 'terceros', loadComponent: () => import('./features/terceros/terceros').then((m) => m.Terceros) },
      { path: 'creditos', loadComponent: () => import('./features/creditos/creditos').then((m) => m.Creditos) },
    ],
  },
  { path: 'dashboard', loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard), canActivate: [hogarGuard] },
  { path: 'subir-pago', loadComponent: () => import('./features/subir-pago/subir-pago').then((m) => m.SubirPago), canActivate: [hogarGuard] },
  { path: 'gestion', loadComponent: () => import('./features/gestion/gestion').then((m) => m.Gestion), canActivate: [hogarGuard] },
  { path: 'gestion/:id', loadComponent: () => import('./features/gestion/gestion-detalle').then((m) => m.GestionDetalle), canActivate: [hogarGuard] },
  { path: 'obligaciones/nueva', loadComponent: () => import('./features/obligaciones/obligacion-form').then((m) => m.ObligacionForm), canActivate: [hogarGuard] },
  { path: 'obligaciones/:id/editar', loadComponent: () => import('./features/obligaciones/obligacion-form').then((m) => m.ObligacionForm), canActivate: [hogarGuard] },
  { path: 'obligaciones/:id', loadComponent: () => import('./features/obligaciones/obligacion-detalle').then((m) => m.ObligacionDetalle), canActivate: [hogarGuard] },
  { path: 'presupuestos', loadComponent: () => import('./features/presupuestos/presupuestos').then((m) => m.Presupuestos), canActivate: [hogarGuard] },
  { path: 'analisis', loadComponent: () => import('./features/analisis/analisis').then((m) => m.Analisis), canActivate: [hogarGuard] },
  { path: 'comprobantes', loadComponent: () => import('./features/comprobantes/comprobantes').then((m) => m.Comprobantes), canActivate: [hogarGuard] },
  { path: 'apariencia', loadComponent: () => import('./features/apariencia/apariencia').then((m) => m.Apariencia), canActivate: [hogarGuard] },
  { path: 'por-confirmar', loadComponent: () => import('./features/por-confirmar/por-confirmar').then((m) => m.PorConfirmar), canActivate: [hogarGuard] },
  { path: 'notificaciones-banco', loadComponent: () => import('./features/notificaciones-banco/notificaciones-banco').then((m) => m.NotificacionesBanco), canActivate: [hogarGuard] },
  { path: 'avisos', loadComponent: () => import('./features/avisos/avisos').then((m) => m.Avisos), canActivate: [hogarGuard] },
  { path: 'cambiar-password', loadComponent: () => import('./features/cambiar-password/cambiar-password').then((m) => m.CambiarPassword), canActivate: [hogarGuard] },
  { path: 'ingresos', redirectTo: 'dinero/ingresos' },
  { path: 'gastos', redirectTo: 'dinero/gastos' },
  { path: 'creditos', redirectTo: 'cuentas/creditos' },
  { path: 'catalogos', loadComponent: () => import('./features/catalogos/catalogos').then((m) => m.Catalogos), canActivate: [hogarGuard] },
];
