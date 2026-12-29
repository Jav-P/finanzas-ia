import { randomUUID } from 'node:crypto';

// Supabase en memoria para los tests: implementa solo lo que usan los
// servicios cubiertos. El token Bearer es directamente el id del usuario.
export type Fila = Record<string, any>;
export type Tablas = Record<string, Fila[]>;

class Consulta {
  private filtros: ((fila: Fila) => boolean)[] = [];
  private accion: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
  private valores: any;
  private soloContar = false;
  private forma: 'lista' | 'single' | 'maybeSingle' = 'lista';
  private opcionesUpsert?: { onConflict?: string; ignoreDuplicates?: boolean };

  constructor(
    private readonly tablas: Tablas,
    private readonly tabla: string,
  ) {}

  select(_columnas?: string, opciones?: { head?: boolean }) {
    this.soloContar = !!opciones?.head;
    return this;
  }
  insert(valores: any) {
    this.accion = 'insert';
    this.valores = valores;
    return this;
  }
  upsert(valores: any, opciones?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.accion = 'upsert';
    this.valores = valores;
    this.opcionesUpsert = opciones;
    return this;
  }
  update(valores: any) {
    this.accion = 'update';
    this.valores = valores;
    return this;
  }
  delete() {
    this.accion = 'delete';
    return this;
  }
  eq(columna: string, valor: unknown) {
    this.filtros.push((f) => f[columna] === valor);
    return this;
  }
  neq(columna: string, valor: unknown) {
    this.filtros.push((f) => f[columna] !== valor);
    return this;
  }
  is(columna: string, valor: unknown) {
    this.filtros.push((f) => (valor === null ? f[columna] == null : f[columna] === valor));
    return this;
  }
  // Solo .not(columna, 'is', null).
  not(columna: string, _operador: string, valor: unknown) {
    this.filtros.push((f) => (valor === null ? f[columna] != null : f[columna] !== valor));
    return this;
  }
  in(columna: string, valores: unknown[]) {
    this.filtros.push((f) => valores.includes(f[columna]));
    return this;
  }
  // Solo las formas "columna.is.null" y "columna.eq.valor".
  or(expresion: string) {
    const partes = expresion.split(',').map((p) => p.split('.'));
    this.filtros.push((f) =>
      partes.some(([columna, op, valor]) => (op === 'is' ? f[columna] == null : f[columna] === valor)),
    );
    return this;
  }
  gte(columna: string, valor: string) {
    this.filtros.push((f) => f[columna] >= valor);
    return this;
  }
  lte(columna: string, valor: string) {
    this.filtros.push((f) => f[columna] <= valor);
    return this;
  }
  order() {
    return this;
  }
  limit() {
    return this;
  }
  single() {
    this.forma = 'single';
    return this;
  }
  maybeSingle() {
    this.forma = 'maybeSingle';
    return this;
  }

  then<T>(resolver: (resultado: any) => T) {
    return Promise.resolve(this.ejecutar()).then(resolver);
  }

  private ejecutar() {
    const filas = (this.tablas[this.tabla] ??= []);
    let resultado: Fila[];
    if (this.accion === 'insert' || this.accion === 'upsert') {
      const claves = this.opcionesUpsert?.onConflict?.split(',') ?? [];
      const actualizables = this.accion === 'upsert' && !this.opcionesUpsert?.ignoreDuplicates && claves.length ? [this.valores].flat() : [];
      for (const v of actualizables) {
        const existente = filas.find((x) => claves.every((c) => x[c] === v[c]));
        if (existente) Object.assign(existente, v);
      }
      resultado = [this.valores]
        .flat()
        .filter((v) => !actualizables.includes(v) || !filas.some((x) => claves.every((c) => x[c] === v[c])))
        .filter((v) => !(this.opcionesUpsert?.ignoreDuplicates && claves.length && filas.some((f) => claves.every((c) => f[c] === v[c]))))
        .map((v) => ({ id: randomUUID(), estado: 'pendiente', ...v }));
      filas.push(...resultado);
    } else {
      resultado = filas.filter((f) => this.filtros.every((filtro) => filtro(f)));
      if (this.accion === 'update') resultado.forEach((f) => Object.assign(f, this.valores));
      if (this.accion === 'delete') this.tablas[this.tabla] = filas.filter((f) => !resultado.includes(f));
    }
    if (this.soloContar) return { count: resultado.length, error: null };
    const copia = structuredClone(resultado);
    const data = this.forma === 'lista' ? copia : (copia[0] ?? null);
    return { data, error: null };
  }
}

export function supabaseFalso(tablas: Tablas) {
  return {
    client: {
      from: (tabla: string) => new Consulta(tablas, tabla),
      rpc: async (nombre: string, args: Fila) => {
        const movimientos = (tablas['movimientos'] ??= []);
        if (nombre === 'eliminar_movimiento') {
          tablas['movimientos'] = movimientos.filter((m) => m['id'] !== args['p_id']);
          return { data: null, error: null };
        }
        const fila = { id: randomUUID(), hogar_id: args['p_hogar'], monto: args['p_monto'], pago_id: args['p_pago'], gasto_id: args['p_gasto'] };
        movimientos.push(fila);
        return { data: fila, error: null };
      },
      auth: {
        getUser: async (token: string) => ({ data: { user: { id: token, email: `${token}@test` } }, error: null }),
      },
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          remove: async () => ({ error: null }),
          createSignedUrl: async (path: string) => ({ data: { signedUrl: path }, error: null }),
          createSignedUrls: async (paths: string[]) => ({
            data: paths.map((path) => ({ path, signedUrl: path })),
            error: null,
          }),
        }),
      },
    },
  };
}
