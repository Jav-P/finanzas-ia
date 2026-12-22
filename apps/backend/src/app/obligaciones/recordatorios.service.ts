import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { UsuariosService } from '../usuarios/usuarios.service';
import { MailService } from '../mail/mail.service';
import { PushService } from '../push/push.service';
import { pesos, textoVencimiento } from '../push/textos';
import { hoyColombia, addDiasIso } from '../common/period';

// Avisa 3 dias y 1 dia antes de que venza una cuota pendiente, y una vez
// cuando ya vencio. Cada aviso se manda una sola vez por cuota, controlado
// por aviso_3d_enviado / aviso_1d_enviado / aviso_vencida_enviado.
@Injectable()
export class RecordatoriosService {
  private readonly logger = new Logger(RecordatoriosService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly usuarios: UsuariosService,
    private readonly mail: MailService,
    private readonly push: PushService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async enviarRecordatorios(): Promise<void> {
    const hoy = hoyColombia();
    // Cada tanda se aisla: si una falla (por ejemplo falta una columna) las
    // demas se envian igual. Las ventanas son rangos (no un dia exacto) para
    // recuperar avisos si el proceso diario fallo o no corrio algun dia.
    const tandas: [string, () => Promise<void>][] = [
      ['3 dias', () => this.avisarPorVencer(addDiasIso(hoy, 2), addDiasIso(hoy, 3), 'aviso_3d_enviado', hoy)],
      ['1 dia', () => this.avisarPorVencer(hoy, addDiasIso(hoy, 1), 'aviso_1d_enviado', hoy)],
      ['vencidas', () => this.avisarVencidas(hoy)],
    ];
    for (const [nombre, tanda] of tandas) {
      try {
        await tanda();
      } catch (error) {
        this.logger.error(`Fallo la tanda de recordatorios (${nombre})`, error instanceof Error ? error.stack : error);
      }
    }
  }

  private async avisarPorVencer(desde: string, hasta: string, columnaAviso: string, hoy: string): Promise<void> {
    const { data: instancias, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('id, obligacion_id, fecha_vencimiento, monto')
      .gte('fecha_vencimiento', desde)
      .lte('fecha_vencimiento', hasta)
      .eq('estado', 'pendiente')
      .eq(columnaAviso, false);
    if (error) throw new Error(error.message);
    for (const instancia of instancias ?? []) {
      const dias = diasEntre(hoy, instancia.fecha_vencimiento);
      await this.avisar(instancia, columnaAviso, (usuario, o) =>
        this.mail.enviarRecordatorioObligacion(usuario.email, o.descripcion, Number(instancia.monto), instancia.fecha_vencimiento, dias),
        (o) => ({
          titulo: `${o.descripcion} ${textoVencimiento(dias)}`,
          cuerpo: `${pesos(Number(instancia.monto))}. ¿Ya lo pagaste?`,
        }),
      );
    }
  }

  // Una sola vez por cuota, y solo las que vencieron en la ultima semana
  // (para no inundar de avisos por cuotas viejas).
  private async avisarVencidas(hoy: string): Promise<void> {
    const { data: instancias, error } = await this.supabase.client
      .from('obligacion_instancias')
      .select('id, obligacion_id, fecha_vencimiento, monto')
      .lt('fecha_vencimiento', hoy)
      .gte('fecha_vencimiento', addDiasIso(hoy, -7))
      .eq('estado', 'pendiente')
      .eq('aviso_vencida_enviado', false);
    if (error) throw new Error(error.message);
    for (const instancia of instancias ?? []) {
      const dias = diasEntre(instancia.fecha_vencimiento, hoy);
      await this.avisar(instancia, 'aviso_vencida_enviado', (usuario, o) =>
        this.mail.enviarObligacionVencida(usuario.email, o.descripcion, Number(instancia.monto), instancia.fecha_vencimiento, dias),
        (o) => ({
          titulo: `${o.descripcion} venció ${dias === 1 ? 'ayer' : `hace ${dias} días`}`,
          cuerpo: `${pesos(Number(instancia.monto))} sin pagar. Toca para registrarlo.`,
        }),
      );
    }
  }

  private async avisar(
    instancia: { id: string; obligacion_id: string },
    columnaAviso: string,
    correo: (usuario: { email: string }, obligacion: { descripcion: string }) => Promise<boolean>,
    texto: (obligacion: { descripcion: string }) => { titulo: string; cuerpo: string },
  ): Promise<void> {
    const { data: obligacion } = await this.supabase.client
      .from('obligaciones')
      .select('hogar_id, usuario_responsable_id, descripcion, activa')
      .eq('id', instancia.obligacion_id)
      .maybeSingle();
    if (!obligacion || obligacion.activa === false) return;

    const destinatarios = obligacion.usuario_responsable_id
      ? [await this.usuarios.findOne(obligacion.usuario_responsable_id)].filter((u): u is NonNullable<typeof u> => !!u)
      : await this.usuarios.findByHogar(obligacion.hogar_id);

    const { titulo, cuerpo } = texto(obligacion);
    for (const usuario of destinatarios) {
      await correo(usuario, obligacion);
      await this.push.enviarAUsuario(usuario.id, { titulo, cuerpo, url: '/pagos', tag: `instancia-${instancia.id}` });
    }

    await this.supabase.client.from('obligacion_instancias').update({ [columnaAviso]: true }).eq('id', instancia.id);
    this.logger.log(`Aviso (${columnaAviso}) enviado para instancia ${instancia.id}`);
  }
}

function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}
