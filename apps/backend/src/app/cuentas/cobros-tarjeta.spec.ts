import { proyectarCobros } from './cobros-tarjeta';

describe('proyectarCobros', () => {
  // Corte el dia 20. Hoy es 10 de marzo: el proximo corte es el 20 de marzo.
  const hoy = '2026-03-10';

  it('una compra de contado cae en el proximo corte', () => {
    const r = proyectarCobros([{ fecha: '2026-03-05', montoTotal: 100000, cuotas: 1 }], 20, hoy, 3);
    expect(r.map((c) => c.monto)).toEqual([100000, 0, 0]);
    expect(r[0].corte).toBe('2026-03-20');
  });

  it('una compra despues del corte pasa al siguiente', () => {
    const r = proyectarCobros([{ fecha: '2026-03-25', montoTotal: 100000, cuotas: 1 }], 20, '2026-03-26', 3);
    expect(r[0].corte).toBe('2026-04-20');
    expect(r.map((c) => c.monto)).toEqual([100000, 0, 0]);
  });

  it('las cuotas se reparten en los cortes siguientes', () => {
    const r = proyectarCobros([{ fecha: '2026-03-05', montoTotal: 300000, cuotas: 3 }], 20, hoy, 4);
    expect(r.map((c) => c.monto)).toEqual([100000, 100000, 100000, 0]);
  });

  it('suma compras distintas y cuotas que vienen de meses anteriores', () => {
    const r = proyectarCobros(
      [
        { fecha: '2026-01-10', montoTotal: 600000, cuotas: 6 }, // corte ene, cuotas ene..jun
        { fecha: '2026-03-02', montoTotal: 50000, cuotas: 1 },
      ],
      20,
      hoy,
      3,
    );
    expect(r.map((c) => c.monto)).toEqual([150000, 100000, 100000]);
  });

  it('cruza el cambio de anio', () => {
    const r = proyectarCobros([{ fecha: '2026-11-05', montoTotal: 400000, cuotas: 4 }], 20, '2026-11-10', 5);
    expect(r.map((c) => c.corte)).toEqual(['2026-11-20', '2026-12-20', '2027-01-20', '2027-02-20', '2027-03-20']);
    expect(r.map((c) => c.monto)).toEqual([100000, 100000, 100000, 100000, 0]);
  });
});
