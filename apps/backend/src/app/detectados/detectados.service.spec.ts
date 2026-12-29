import { BadRequestException, NotFoundException } from '@nestjs/common';
import { supabaseFalso, Tablas } from '../../testing/supabase-falso';
import { DetectadosService, claveOrigen, fechaColombia } from './detectados.service';

const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

function crear(tablas: Tablas = {}) {
  const creados: any[] = [];
  const gastos = {
    create: jest.fn(async (_hogar: string, dto: any) => {
      creados.push(dto);
      return { id: 'g1', ...dto, items: [] };
    }),
  };
  const movimientos = {
    confirmarIngreso: jest.fn(async (_hogar: string, dto: any) => ({ id: 'mv1', ...dto })),
    registrarIngresoSuelto: jest.fn(async (_hogar: string, cuentaId: string, monto: number, fecha: string, descripcion: string) => ({ id: 'mv2', cuentaId, monto, fecha, descripcion })),
  };
  const push = { enviarAHogar: jest.fn(async () => undefined) };
  const servicio = new DetectadosService(supabaseFalso(tablas) as never, gastos as never, movimientos as never, push as never);
  return { servicio, tablas, gastos, creados, movimientos, push };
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

  it('un ingreso detectado queda como ingreso y avisa al hogar con un push', async () => {
    const { servicio, tablas, push } = crear();
    const r = await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|9', tipo: 'ingreso', monto: 1500000, comercio: 'Maria Lopez', ocurridoEn: hace(1) }]);
    expect(r.nuevos).toBe(1);
    expect(tablas['movimientos_detectados'][0]).toMatchObject({ tipo: 'ingreso', monto: 1500000 });
    expect(push.enviarAHogar).toHaveBeenCalledWith('h1', expect.objectContaining({ url: '/por-confirmar', titulo: 'Llegó un ingreso' }));
  });

  it('los gastos no mandan aviso y un fallo del aviso no tumba el registro', async () => {
    const { servicio, push } = crear();
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|1', monto: 5000, ocurridoEn: hace(1) }]);
    expect(push.enviarAHogar).not.toHaveBeenCalled();
    push.enviarAHogar.mockRejectedValueOnce(new Error('fcm caido'));
    const r = await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|2', tipo: 'ingreso', monto: 7000, ocurridoEn: hace(1) }]);
    expect(r.nuevos).toBe(1);
  });

  it('un gasto y un ingreso del mismo monto a la vez no se toman por duplicados', async () => {
    const { servicio } = crear();
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|1', monto: 20000, ocurridoEn: hace(1) }]);
    const r = await servicio.registrar('h1', 'u1', [{ idOrigen: 'a|2', tipo: 'ingreso', monto: 20000, ocurridoEn: hace(1) }]);
    expect(r.nuevos).toBe(1);
  });

  it('confirmar un ingreso esperado usa la confirmacion de ingresos de siempre', async () => {
    const { servicio, tablas, movimientos } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', tipo: 'ingreso', estado: 'pendiente', monto: '3000000', moneda: 'COP', cuenta_id: 'c1', ocurrido_en: '2026-12-22T15:00:00.000Z' }],
    });
    await servicio.confirmar('h1', 'u1', 'm1', { ingresoId: 'i1', periodo: '2026-12' });
    expect(movimientos.confirmarIngreso).toHaveBeenCalledWith('h1', { ingresoId: 'i1', periodo: '2026-12', cuentaId: 'c1', monto: 3000000, fecha: '2026-12-22' });
    expect(tablas['movimientos_detectados'][0].estado).toBe('confirmado');
  });

  it('confirmar un ingreso suelto lo registra en la cuenta elegida y exige cuenta', async () => {
    const { servicio, tablas, movimientos } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', tipo: 'ingreso', estado: 'pendiente', monto: 80000, moneda: 'COP', comercio: 'Maria Lopez', ocurrido_en: hace(1) }],
    });
    await expect(servicio.confirmar('h1', 'u1', 'm1', {})).rejects.toBeInstanceOf(BadRequestException);
    expect(tablas['movimientos_detectados'][0].estado).toBe('pendiente');
    await servicio.confirmar('h1', 'u1', 'm1', { cuentaId: 'c9' });
    expect(movimientos.registrarIngresoSuelto).toHaveBeenCalledWith('h1', 'c9', 80000, expect.any(String), 'Ingreso de Maria Lopez');
    expect(tablas['movimientos_detectados'][0].estado).toBe('confirmado');
  });

  it('confirmar un gasto sin categoria falla y lo deja pendiente', async () => {
    const { servicio, tablas } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', estado: 'pendiente', monto: 10, moneda: 'COP', ocurrido_en: hace(1) }],
    });
    await expect(servicio.confirmar('h1', 'u1', 'm1', {})).rejects.toBeInstanceOf(BadRequestException);
    expect(tablas['movimientos_detectados'][0].estado).toBe('pendiente');
  });

  it('al confirmar con una cuenta, ese origen queda relacionado y lo siguiente llega con la cuenta puesta', async () => {
    const { servicio, tablas } = crear({
      movimientos_detectados: [
        { id: 'm1', hogar_id: 'h1', estado: 'pendiente', monto: 100, moneda: 'COP', ultimos4: '5555', banco: 'Davivienda', ocurrido_en: hace(5) },
        { id: 'm2', hogar_id: 'h1', estado: 'pendiente', monto: 200, moneda: 'COP', ultimos4: '5555', banco: 'Davivienda', ocurrido_en: hace(4) },
        { id: 'm3', hogar_id: 'h1', estado: 'pendiente', monto: 300, moneda: 'COP', ultimos4: '7777', banco: 'Davivienda', ocurrido_en: hace(3) },
      ],
    });
    await servicio.confirmar('h1', 'u1', 'm1', { categoriaId: 'cat', cuentaId: 'c9' });
    expect(tablas['detectados_vinculos']).toEqual([expect.objectContaining({ hogar_id: 'h1', clave: 'd:5555', cuenta_id: 'c9' })]);
    // el que ya esperaba con la misma tarjeta recibe la cuenta; otra tarjeta no
    expect(tablas['movimientos_detectados'].find((m) => m.id === 'm2')?.cuenta_id).toBe('c9');
    expect(tablas['movimientos_detectados'].find((m) => m.id === 'm3')?.cuenta_id ?? null).toBeNull();
    // un movimiento nuevo de esa tarjeta ya llega relacionado
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'n1', monto: 999, ultimos4: '5555', banco: 'Davivienda', ocurridoEn: hace(1) }]);
    expect(tablas['movimientos_detectados'].find((m) => m.id_origen === 'n1')?.cuenta_id).toBe('c9');
  });

  it('sin numeros en el aviso, la relacion se hace por banco; volver a elegir la cambia', async () => {
    const { servicio, tablas } = crear({
      movimientos_detectados: [{ id: 'm1', hogar_id: 'h1', tipo: 'ingreso', estado: 'pendiente', monto: 50, moneda: 'COP', banco: 'Nequi', ocurrido_en: hace(5) }],
    });
    await servicio.confirmar('h1', 'u1', 'm1', { cuentaId: 'c1' });
    await servicio.registrar('h1', 'u1', [{ idOrigen: 'n1', tipo: 'ingreso', monto: 70, banco: 'Nequi', ocurridoEn: hace(1) }]);
    expect(tablas['movimientos_detectados'].find((m) => m.id_origen === 'n1')?.cuenta_id).toBe('c1');
    await servicio.confirmar('h1', 'u1', tablas['movimientos_detectados'].find((m) => m.id_origen === 'n1')!.id, { cuentaId: 'c2' });
    expect(tablas['detectados_vinculos']).toHaveLength(1);
    expect(tablas['detectados_vinculos'][0].cuenta_id).toBe('c2');
  });

  it('claveOrigen prefiere los digitos y cae al banco', () => {
    expect(claveOrigen('1234', 'Davivienda')).toBe('d:1234');
    expect(claveOrigen(null, ' Nequi ')).toBe('b:nequi');
    expect(claveOrigen(null, null)).toBeNull();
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
