import { fecha, id, lista, opc, parcial, positivo, revisar, texto, entero } from './validar';

describe('validar', () => {
  const esquema = { usuarioId: id, monto: positivo, fecha, nota: opc(texto(5)) };
  const ok = { usuarioId: 'u-1', monto: 1000, fecha: '2026-12-17' };

  it('acepta un cuerpo correcto, incluso con numeros como texto', () => {
    expect(revisar(ok, esquema)).toBeNull();
    expect(revisar({ ...ok, monto: '1000.5' }, esquema)).toBeNull();
  });
  it('rechaza montos no positivos, NaN y desbordados', () => {
    for (const monto of [0, -5, 'abc', NaN, Infinity, 1e20, '', null]) {
      expect(revisar({ ...ok, monto }, esquema)).not.toBeNull();
    }
  });
  it('rechaza fechas falsas', () => {
    expect(revisar({ ...ok, fecha: '2026-02-31' }, esquema)).not.toBeNull();
    expect(revisar({ ...ok, fecha: '17/12/2026' }, esquema)).not.toBeNull();
  });
  it('rechaza ids con caracteres raros (evita inyectar filtros)', () => {
    expect(revisar({ ...ok, usuarioId: 'a,b.eq.c' }, esquema)).not.toBeNull();
    expect(revisar({ ...ok, usuarioId: 123 }, esquema)).not.toBeNull();
  });
  it('exige los campos requeridos y respeta los opcionales', () => {
    expect(revisar({ monto: 1, fecha: '2026-01-01' }, esquema)).toBe('usuarioId es requerido');
    expect(revisar({ ...ok, nota: null }, esquema)).toBeNull();
    expect(revisar({ ...ok, nota: 'demasiado largo' }, esquema)).not.toBeNull();
  });
  it('parcial hace todo opcional pero valida lo que venga', () => {
    expect(revisar({}, parcial(esquema))).toBeNull();
    expect(revisar({ monto: -1 }, parcial(esquema))).not.toBeNull();
  });
  it('valida listas y enteros', () => {
    expect(revisar({ items: [{ n: 1 }, { n: 99 }] }, { items: lista({ n: entero(1, 5) }) })).toContain('elemento 2');
    expect(revisar(null, esquema)).not.toBeNull();
  });
});
