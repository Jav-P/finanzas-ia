import { venderFifo } from './divisas';

describe('venderFifo', () => {
  const lotes = [
    { id: 'a', restante: 100, tasa: 4000 },
    { id: 'b', restante: 50, tasa: 4400 },
  ];

  it('vende primero del lote mas viejo', () => {
    const r = venderFifo(lotes, 60, 4200);
    expect(r.resultado).toBe(12000);
    expect(r.consumos).toEqual([{ id: 'a', restante: 40 }]);
  });

  it('cruza varios lotes y puede dar perdida', () => {
    const r = venderFifo(lotes, 120, 4100);
    // 100*(100) + 20*(-300) = 4000
    expect(r.resultado).toBe(4000);
    expect(r.consumos).toEqual([
      { id: 'a', restante: 0 },
      { id: 'b', restante: 30 },
    ]);
  });

  it('rechaza vender mas de lo que hay', () => {
    expect(() => venderFifo(lotes, 151, 4000)).toThrow();
  });

  it('los lotes sin tasa no aportan ganancia ni perdida', () => {
    const r = venderFifo([{ id: 'x', restante: 10, tasa: null }, { id: 'y', restante: 10, tasa: 4000 }], 15, 4100);
    expect(r.resultado).toBe(500);
  });
});
