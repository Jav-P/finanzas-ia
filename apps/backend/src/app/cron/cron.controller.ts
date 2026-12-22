import { Logger, Controller, Headers, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Public } from '../auth/public.decorator';
import { ObligacionesService } from '../obligaciones/obligaciones.service';
import { RecordatoriosService } from '../obligaciones/recordatorios.service';
import { TarjetaRecordatoriosService } from '../cuentas/tarjeta-recordatorios.service';
import { CuentasSchedulerService } from '../cuentas/cuentas-scheduler.service';

// Disparador externo (ver .github/workflows/cron-diario.yml): un cron en
// memoria (@Cron) solo corre si el proceso esta despierto justo a esa
// hora, y en Railway no hay garantia de eso. Pegandole a este endpoint
// una vez al dia desde GitHub Actions se fuerza a que las tareas
// diarias corran siempre, sin depender de que el proceso siga vivo.
@Controller('cron')
export class CronController {
  private readonly logger = new Logger(CronController.name);

  constructor(
    private readonly config: ConfigService,
    private readonly obligaciones: ObligacionesService,
    private readonly recordatorios: RecordatoriosService,
    private readonly tarjetaRecordatorios: TarjetaRecordatoriosService,
    private readonly cuentasScheduler: CuentasSchedulerService,
  ) {}

  @Public()
  @Post('diario')
  async diario(@Headers('authorization') authorization?: string) {
    const esperado = this.config.getOrThrow<string>('CRON_SECRET');
    if (authorization !== `Bearer ${esperado}`) {
      throw new UnauthorizedException();
    }

    // Cada paso va aislado: que falle uno (por ejemplo la API de tasas de
    // cambio) no debe impedir los recordatorios ni los demas.
    const resultado: Record<string, unknown> = {};
    const paso = async (nombre: string, tarea: () => Promise<unknown>) => {
      try {
        resultado[nombre] = (await tarea()) ?? 'ok';
      } catch (error) {
        this.logger.error(`Cron diario: fallo "${nombre}"`, error instanceof Error ? error.stack : error);
        resultado[nombre] = `error: ${error instanceof Error ? error.message : 'desconocido'}`;
      }
    };
    await paso('instancias', () => this.obligaciones.generarPendientes());
    await paso('tasasCambio', () => this.cuentasScheduler.actualizarTasasCambio());
    await paso('recordatoriosObligaciones', () => this.recordatorios.enviarRecordatorios());
    await paso('recordatoriosTarjetas', () => this.tarjetaRecordatorios.enviarRecordatorios());
    await paso('fotoPatrimonio', () => this.cuentasScheduler.fotoDiariaPatrimonio());

    return { ok: Object.values(resultado).every((r) => !String(r).startsWith('error')), ...resultado };
  }
}
