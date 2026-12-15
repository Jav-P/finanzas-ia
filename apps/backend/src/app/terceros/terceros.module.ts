import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { CuentasModule } from '../cuentas/cuentas.module';
import { TercerosController } from './terceros.controller';
import { TercerosService } from './terceros.service';

@Module({
  imports: [SupabaseModule, CuentasModule],
  controllers: [TercerosController],
  providers: [TercerosService],
})
export class TercerosModule {}
