import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { ES_APP_NATIVA } from './app/core/config';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

// Necesario para instalar la app y recibir avisos con la app cerrada.
// En la app de Android no se usa: los archivos ya viajan dentro del APK.
if ('serviceWorker' in navigator && !ES_APP_NATIVA) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.error('No se pudo registrar el service worker', err));
  });
}
