import { ContextoRegistro, sanearBorrador } from './borrador';

const ctx: ContextoRegistro = {
  hoy: '2026-12-15',
  categorias: [{ id: 'c1', nombre: 'Mercado' }],
  cuentas: [{ id: 'a1', nombre: 'Visa', tipo: 'tarjeta_credito' }],
  instancias: [{ id: 'i1', descripcion: 'Arriendo', monto: 1800000, fechaVencimiento: '2026-12-16' }],
};

describe('sanearBorrador', () => {
  it('conserva un borrador valido', () => {
    const b = sanearBorrador({ tipo: 'gasto', monto: 85000, descripcion: 'Mercado', fecha: '2026-12-14', categoriaId: 'c1', cuentaId: 'a1' }, ctx);
    expect(b).toMatchObject({ tipo: 'gasto', monto: 85000, categoriaId: 'c1', cuentaId: 'a1', fecha: '2026-12-14' });
  });

  it('descarta ids que no son del hogar (no se fia del modelo)', () => {
    const b = sanearBorrador({ tipo: 'gasto', monto: 10, categoriaId: 'ajena', cuentaId: 'ajena' }, ctx);
    expect(b.categoriaId).toBeNull();
    expect(b.cuentaId).toBeNull();
  });

  it('un pago toma el monto de la obligacion si falta', () => {
    const b = sanearBorrador({ tipo: 'pago', instanciaId: 'i1' }, ctx);
    expect(b).toMatchObject({ tipo: 'pago', instanciaId: 'i1', monto: 1800000 });
  });

  it('corrige montos y fechas raros y no revienta con basura', () => {
    expect(sanearBorrador({ tipo: 'gasto', monto: -5, fecha: 'ayer' }, ctx)).toMatchObject({ monto: null, fecha: '2026-12-15' });
    expect(sanearBorrador('basura', ctx)).toMatchObject({ tipo: null, monto: null });
    expect(sanearBorrador({ tipo: 'ingreso', categoriaId: 'c1' }, ctx).categoriaId).toBeNull();
  });
});
