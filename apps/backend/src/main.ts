import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app/app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Detras del proxy de Railway: sin esto todas las IP serian la del proxy y
  // el limite de peticiones no distinguiria usuarios.
  app.set('trust proxy', 1);

  // Cabeceras de seguridad. La CSP queda desactivada: el Angular compilado
  // usa estilos/scripts en linea y romperia la app sin poder probarlo aqui.
  app.use(helmet({ contentSecurityPolicy: false }));

  // El front se sirve desde este mismo servidor (mismo origen), asi que solo
  // hace falta CORS para desarrollo local o dominios listados a mano.
  const origenes = [process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS ?? '').split(','), 'http://localhost:4200',
    // La app de Android (Capacitor) hace sus peticiones desde estos origenes.
    'https://localhost', 'capacitor://localhost']
    .map((o) => o?.trim().replace(/\/$/, ''))
    .filter((o): o is string => !!o);
  app.enableCors({ origin: origenes });

  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);
  const port = process.env.PORT || 3010;
  await app.listen(port);
  Logger.log(`Application is running on: http://localhost:${port}/${globalPrefix}`);
}

bootstrap();
