import { Throttle } from '@nestjs/throttler';
import { BadRequestException, Body, Controller, Post } from '@nestjs/common';
import { HogarActual } from '../auth/usuario-actual.decorator';
import { SupabaseService } from '../supabase/supabase.service';
import { ClaudeService } from '../ocr/claude.service';
import { hoyColombia } from '../common/period';
import { BorradorRegistro, ContextoRegistro, construirPrompt, sanearBorrador } from './borrador';

@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('registro')
export class RegistroController {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly claude: ClaudeService,
  ) {}

  // "mercado 85 mil con tarjeta" -> borrador que el usuario confirma en la
  // app. No guarda nada: solo interpreta la frase.
  @Post('frase')
  async frase(@HogarActual() hogarId: string, @Body() body: { texto?: string }): Promise<BorradorRegistro> {
    const texto = typeof body?.texto === 'string' ? body.texto.trim() : '';
    if (!texto || texto.length > 300) {
      throw new BadRequestException('Escribe una frase de hasta 300 caracteres');
    }

    const ctx = await this.contexto(hogarId);
    const crudo = await this.claude.interpretarTexto<unknown>(construirPrompt(texto, ctx));
    return sanearBorrador(crudo, ctx);
  }

  private async contexto(hogarId: string): Promise<ContextoRegistro> {
    const [{ data: categorias }, { data: cuentas }, { data: obligaciones }] = await Promise.all([
      this.supabase.client.from('categorias').select('id, nombre').or(`hogar_id.eq.${hogarId},hogar_id.is.null`),
      this.supabase.client.from('cuentas').select('id, nombre, tipo').eq('hogar_id', hogarId),
      this.supabase.client.from('obligaciones').select('id, descripcion').eq('hogar_id', hogarId).eq('activa', true),
    ]);

    const descripcionPorId = new Map((obligaciones ?? []).map((o) => [o.id, o.descripcion as string]));
    const { data: instancias } = descripcionPorId.size
      ? await this.supabase.client
          .from('obligacion_instancias')
          .select('id, obligacion_id, monto, fecha_vencimiento')
          .in('obligacion_id', [...descripcionPorId.keys()])
          .eq('estado', 'pendiente')
          .order('fecha_vencimiento')
          .limit(40)
      : { data: [] };

    return {
      hoy: hoyColombia(),
      categorias: categorias ?? [],
      cuentas: cuentas ?? [],
      instancias: (instancias ?? []).map((i) => ({
        id: i.id,
        descripcion: descripcionPorId.get(i.obligacion_id) ?? '',
        monto: Number(i.monto),
        fechaVencimiento: i.fecha_vencimiento,
      })),
    };
  }
}
