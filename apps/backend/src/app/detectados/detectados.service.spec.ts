import { BadRequestException, NotFoundException } from '@nestjs/common';
import { supabaseFalso, Tablas } from '../../testing/supabase-falso';
import { DetectadosService, fechaColombia } from './detectados.service';

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function crear(tablas: Tablas = {}) {
  const creados: any[] = [];
  const gastos = {
    create: jest.fn(async (_hogar: string, dto: any) => {
      creados.push(dto);
      return { id: 'g1', ...dto, items: [] };
    }),
  };
  const servicio = new DetectadosService(supabaseFalso(tablas) as never, gastos as never);
  return { servicio, tablas, gastos, creados };
}

describe('Detectados', () => {
  it('guarda un gasto nuevo y relaciona la cuenta por los ultimos 4 digitos', async () => {
    const { servicio, tablas } = crear({ cuentas: [{ id: 'c1', hogar_id: 'h1', ultimos4: '1234' }] });
    const r = await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|1', monto: 45000, comercio: 'Exito', ultimos4: '1234', ocurridoEn: hace(1) }]);
    expect(r.nuevos).toBe(1);
    expect(tablas['movimientos_detectados'][0]).toMatchObject({ hogar_id: 'h1', cuenta_id: 'c1', monto: 45000, estado: 'pendiente' });
  });

  it('no deja la cuenta si hay dos con los mismos ultimos 4 digitos', async () => {
    const { servicio, tablas } = crear({
      cuentas: [
        { id: 'c1', hogar_id: 'h1', ultimos4: '1234' },
        { id: 'c2', hogar_id: 'h1', ultimos4: '1234' },
      ],
    });
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|1', monto: 100, ultimos4: '1234', ocurridoEn: hace(1) }]);
    expect(tablas['movimientos_detectados'][0].cuenta_id).toBeNull();
  });

  it('reenviar la misma notificacion no duplica', async () => {
    const { servicio, tablas } = crear();
    const item = { idOrigen: 'a|1', monto: 9000, ocurridoEn: hace(10) };
    expect((await servicio.registrar('h1', 'u1', [item])).nuevos).toBe(1);
    expect((await servicio.registrar('h1', 'u1', [item])).nuevos).toBe(0);
    expect(tablas['movimientos_detectados']).toHaveLength(1);
  });

  it('el mismo cobro avisado por dos apps (casi a la vez) cuenta una sola vez', async () => {
    const { servicio, tablas } = crear();
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'app|1', monto: 52000, ultimos4: '9999', ocurridoEn: hace(5) }]);
    const r = await servicio.registrar('h1', 'u2', [{ idOrigen: 'sms|1', monto: 52000, ultimos4: '9999', ocurridoEn: hace(4) }]);
    expect(r.nuevos).toBe(0);
    expect(tablas['movimientos_detectados']).toHaveLength(1);
  });

  it('dos compras iguales pero separadas en el tiempo son dos gastos', async () => {
    const { servicio } = crear();
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|1', monto: 8000, ocurridoEn: hace(60) }]);
    const r = await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|2', monto: 8000, ocurridoEn: hace(1) }]);
    expect(r.nuevos).toBe(1);
  });

  it('ignora avisos viejos o del futuro y rechaza fechas invalidas', async () => {
    const { servicio, tablas } = crear();
    const viejo = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
    const futuro = new Date(Date.now() + 3 * 3600_000).toISOString();
    const r = await servicio.registrar('h1', 'u1', [
      { idOrigen: 'v', monto: 1000, ocurridoEn: viejo },
      { idOrigen: 'f', monto: 1000, ocurridoEn: futuro },
    ]);
    expect(r.nuevos).toBe(0);
    expect(tablas['movimientos_detectados'] ?? []).toHaveLength(0);
    await expect(servicio.registrar('h1', 'u1', [{ idOrigen: 'x', monto: 1, ocurridoEn: 'ayer' }])).rejects.toBeInstanceOf(BadRequestException);
  });

  it('solo lista los pendientes de su hogar', async () => {
    const { servicio } = crear({
      movimientos_detectados: [
        { id: '1', hogar_id: 'h1', estado: 'pendiente', monto: 10, moneda: 'COP', ocurrido_en: hace(1) },
        { id: '2', hogar_id: 'h1', estado: 'descartado', monto: 20, moneda: 'COP', ocurrido_en: hace(1) },
        { id: '3', hogar_id: 'h2', estado: 'pendiente', monto: 30, moneda: 'COP', ocurrido_en: hace(1) },
      ],
    });
    expect((await servicio.pendientes('h1')).map((m) => m.id)).toEqual(['1']);
  });

  it('confirmar crea el gasto con los datos del movimiento y lo marca confirmado', async () => {
    const { servicio, tablas, creados } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', estado: 'pendiente', monto: '45000', moneda: 'COP', comercio: 'Exito', cuenta_id: 'c1', ocurrido_en: '2026-12-22T03:30:00.000Z' }],
    });
    const gasto = await servicio.confirmar('h1', 'u1', 'm1', { categoriaId: 'cat1' });
    expect(gasto.id).toBe('g1');
    expect(creados[0]).toMatchObject({ usuarioId: 'u1', categoriaId: 'cat1', cuentaId: 'c1', descripcion: 'Exito', montoTotal: 45000, fecha: '2026-12-21' });
    expect(tablas['movimientos_detectados'][0]).toMatchObject({ estado: 'confirmado', gasto_id: 'g1' });
    await expect(servicio.confirmar('h1', 'u1', 'm1', { categoriaId: 'cat1' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('confirmar no toca movimientos de otro hogar y vuelve a pendiente si el gasto falla', async () => {
    const { servicio, tablas, gastos } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', estado: 'pendiente', monto: 10, moneda: 'COP', ocurrido_en: hace(1) }],
    });
    await expect(servicio.confirmar('h2', 'u9', 'm1', { categoriaId: 'c' })).rejects.toBeInstanceOf(NotFoundException);
    gastos.create.mockRejectedValueOnce(new Error('categoria invalida'));
    await expect(servicio.confirmar('h1', 'u1', 'm1', { categoriaId: 'x' })).rejects.toThrow('categoria invalida');
    expect(tablas['movimientos_detectados'][0].estado).toBe('pendiente');
  });

  it('descartar solo funciona sobre pendientes del propio hogar', async () => {
    const { servicio, tablas } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', estado: 'pendiente', monto: 10, moneda: 'COP', ocurrido_en: hace(1) }],
    });
    await expect(servicio.descartar('h2', 'm1')).rejects.toBeInstanceOf(NotFoundException);
    await servicio.descartar('h1', 'm1');
    expect(tablas['movimientos_detectados'][0].estado).toBe('descartado');
  });

  it('la fecha del gasto es la de Colombia, no la UTC', () => {
    expect(fechaColombia(new Date('2026-12-22T03:30:00Z'))).toBe('2026-12-21');
    expect(fechaColombia(new Date('2026-12-22T12:00:00Z'))).toBe('2026-12-22');
  });
});
