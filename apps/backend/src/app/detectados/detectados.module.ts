import { Module } from '@nestjs/common';
import { CuentasModule } from '../cuentas/cuentas.module';
import { GastosModule } from '../gastos/gastos.module';
import { PushModule } from '../push/push.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { DetectadosController } from './detectados.controller';
import { DetectadosService } from './detectados.service';

@Module({
  imports: [SupabaseModule, GastosModule, CuentasModule, PushModule],
  controllers: [DetectadosController],
  providers: [DetectadosService],
})
export class DetectadosModule {}
