import { BadRequestException } from '@nestjs/common';
import type { SupabaseService } from '../supabase/supabase.service';
import { throwIfError } from './throw-if-error';

type Tabla = 'usuarios' | 'categorias' | 'lugares' | 'medios_pago' | 'productos' | 'cuentas' | 'terceros_fondos';

export type Referencias = Partial<Record<Tabla, (string | null | undefined)[]>>;

// El backend usa la service role y el schema no tiene RLS ni FKs para la
// mayoria de relaciones, asi que un ID que llega del cliente puede ser de
// otro hogar. Llamar esto ANTES de escribir nada, con cada ID que venga
// en el body. Los valores vacios (campo opcional) se ignoran.
export async function asegurarDelHogar(
  client: SupabaseService['client'],
  hogarId: string,
  referencias: Referencias,
): Promise<void> {
  for (const [tabla, valores] of Object.entries(referencias)) {
    const ids = [...new Set(valores.filter((id): id is string => !!id))];
    if (!ids.length) continue;

    let query = client.from(tabla).select('id').in('id', ids);
    // Las categorias predeterminadas (hogar_id null) sirven a todos.
    query =
      tabla === 'categorias'
        ? query.or(`hogar_id.is.null,hogar_id.eq.${hogarId}`)
        : query.eq('hogar_id', hogarId);

    const { data, error } = await query;
    throwIfError(error);
    if ((data ?? []).length !== ids.length) {
      throw new BadRequestException(`Referencia no válida en tu hogar (${tabla})`);
    }
  }
}
