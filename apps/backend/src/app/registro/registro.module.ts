import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { OcrModule } from '../ocr/ocr.module';
import { RegistroController } from './registro.controller';

@Module({
  imports: [SupabaseModule, OcrModule],
  controllers: [RegistroController],
})
export class RegistroModule {}
