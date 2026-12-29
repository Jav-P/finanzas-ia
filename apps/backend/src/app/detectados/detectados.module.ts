import { Module } from '@nestjs/common';
import { GastosModule } from '../gastos/gastos.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { DetectadosController } from './detectados.controller';
import { DetectadosService } from './detectados.service';

@Module({
  imports: [SupabaseModule, GastosModule],
  controllers: [DetectadosController],
  providers: [DetectadosService],
})
export class DetectadosModule {}
