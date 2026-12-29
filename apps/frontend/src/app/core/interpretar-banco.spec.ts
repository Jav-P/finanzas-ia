import { aNumero, interpretarGasto } from './interpretar-banco';

describe('aNumero', () => {
  it('entiende los formatos de monto', () => {
    expect(aNumero('50.000')).toBe(50000);
    expect(aNumero('1.234.567')).toBe(1234567);
    expect(aNumero('1.234.567,89')).toBe(1234567.89);
    expect(aNumero('1,234,567.89')).toBe(1234567.89);
    expect(aNumero('12,5')).toBe(12.5);
    expect(aNumero('12.50')).toBe(12.5);
    expect(aNumero('45000')).toBe(45000);
    expect(aNumero('1.500')).toBe(1500);
  });
});

describe('interpretarGasto', () => {
  it('compra con tarjeta de credito', () => {
    expect(interpretarGasto('Bancolombia', 'Compraste $50.000 en EXITO WILSON con tu T.Cred *1234, el 22/12/2026 a las 14:35.')).toEqual({
      monto: 50000, moneda: 'COP', comercio: 'Exito Wilson', ultimos4: '1234',
    });
  });

  it('compra con la tarjeta terminada en', () => {
    expect(interpretarGasto('Davivienda', 'Davivienda: compra por $45.900 en TIENDA D1 con tu tarjeta terminada en 4521 el 22/12/2026.')).toEqual({
      monto: 45900, moneda: 'COP', comercio: 'Tienda D1', ultimos4: '4521',
    });
  });

  it('pago por Nequi sin tarjeta', () => {
    expect(interpretarGasto('Nequi', 'Pagaste $12.000 en Rappi Colombia.')).toEqual({
      monto: 12000, moneda: 'COP', comercio: 'Rappi Colombia', ultimos4: null,
    });
  });

  it('titulo y texto separados', () => {
    const r = interpretarGasto('Compra aprobada', 'Por $8.500 en JUAN VALDEZ tarjeta *9876');
    expect(r).toMatchObject({ monto: 8500, comercio: 'Juan Valdez', ultimos4: '9876' });
  });

  it('retiro en cajero y montos con decimales', () => {
    expect(interpretarGasto('Banco', 'Retiraste $200.000 en cajero con tu tarjeta debito *1111')?.monto).toBe(200000);
    expect(interpretarGasto('Banco', 'Compra por COP 1.234.567,50 en FALABELLA')?.monto).toBe(1234567.5);
  });

  it('compras en dolares', () => {
    expect(interpretarGasto('Banco', 'Compraste USD 12.50 en NETFLIX con tu T.Cred *4444')).toMatchObject({ monto: 12.5, moneda: 'USD', comercio: 'Netflix', ultimos4: '4444' });
  });

  it('transferencia enviada', () => {
    expect(interpretarGasto('Nequi', 'Enviaste $20.000 a Juan Perez')).toMatchObject({ monto: 20000, comercio: 'Juan Perez' });
  });

  it('ignora lo que no es un gasto', () => {
    const noGastos = [
      'Recibiste $100.000 de Maria Lopez',
      'Te consignaron $500.000 en tu cuenta *1234',
      'Tu clave dinamica es 123456',
      'Compra rechazada por $50.000 en EXITO. Fondos insuficientes',
      'Tu compra por $30.000 no fue aprobada',
      'Realizaste el pago de tu tarjeta por $300.000',
      'Aprovecha 30% de descuento en tus compras',
      'Tu saldo disponible es $1.500.000',
      'Devolucion por $20.000 en tu tarjeta *1234',
    ];
    for (const t of noGastos) expect(interpretarGasto('Banco', t)).toBeNull();
  });

  it('sin monto no hay gasto', () => {
    expect(interpretarGasto('Banco', 'Compraste en Exito con tu tarjeta')).toBeNull();
  });
});
