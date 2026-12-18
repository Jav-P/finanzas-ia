import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { supabaseFalso, type Tablas } from '../testing/supabase-falso';
import { SupabaseService } from './supabase/supabase.service';
import { AuthGuard } from './auth/auth.guard';
import { CategoriasController } from './categorias/categorias.controller';
import { CategoriasService } from './categorias/categorias.service';
import { MovimientosService } from './cuentas/movimientos.service';
import { GastosController } from './gastos/gastos.controller';
import { GastosService } from './gastos/gastos.service';
import { IngresosController } from './ingresos/ingresos.controller';
import { IngresosService } from './ingresos/ingresos.service';
import { InstanciasController } from './instancias/instancias.controller';
import { InstanciasService } from './instancias/instancias.service';
import { LugaresController } from './lugares/lugares.controller';
import { LugaresService } from './lugares/lugares.service';
import { MediosPagoController } from './medios-pago/medios-pago.controller';
import { MediosPagoService } from './medios-pago/medios-pago.service';
import { ObligacionesController } from './obligaciones/obligaciones.controller';
import { ObligacionesService } from './obligaciones/obligaciones.service';
import { PresupuestosController } from './presupuestos/presupuestos.controller';
import { PresupuestosService } from './presupuestos/presupuestos.service';
import { ProductosController } from './productos/productos.controller';
import { ProductosService } from './productos/productos.service';

// Ana es del hogar A (duena de todos los registros) y Beto del hogar B.
const ANA = 'usuario-ana';
const BETO = 'usuario-beto';

function datos(): Tablas {
  const a = { hogar_id: 'hogar-a' };
  const b = { hogar_id: 'hogar-b' };
  const obligacion = { categoria_id: 'cat-a', recurrencia: 'mensual', activa: true, monto: 1000000, fecha_inicio: '2020-01-05' };
  return {
    usuarios: [
      { id: ANA, ...a, nombre: 'Ana' },
      { id: BETO, ...b, nombre: 'Beto' },
    ],
    categorias: [
      { id: 'cat-global', hogar_id: null, nombre: 'Arriendo' },
      { id: 'cat-a', ...a, nombre: 'Casa A' },
      { id: 'cat-b', ...b, nombre: 'Casa B' },
    ],
    lugares: [{ id: 'lugar-a', ...a, nombre: 'Tienda' }],
    medios_pago: [{ id: 'medio-a', ...a, nombre: 'Efectivo', tipo: 'efectivo' }],
    cuentas: [{ id: 'cuenta-a', ...a, tipo: 'ahorros' }],
    productos: [{ id: 'prod-a', ...a, nombre: 'Arroz' }],
    ingresos: [{ id: 'ingreso-a', ...a, monto: 10 }],
    presupuestos: [{ id: 'presu-a', ...a, categoria_id: 'cat-a' }],
    gastos: [{ id: 'gasto-a', ...a, categoria_id: 'cat-a', monto_total: 5000, fecha: '2026-01-01' }],
    gasto_items: [{ id: 'item-a', gasto_id: 'gasto-a', producto_id: 'prod-a', cantidad: 1, precio_unitario: 5000 }],
    obligaciones: [
      { id: 'obl-a', ...a, ...obligacion },
      { id: 'obl-b', ...b, ...obligacion, categoria_id: 'cat-b' },
    ],
    obligacion_instancias: [
      { id: 'inst-a', obligacion_id: 'obl-a', monto: 1000000, estado: 'pendiente', fecha_vencimiento: '2020-01-05' },
      { id: 'inst-b', obligacion_id: 'obl-b', monto: 1000000, estado: 'pendiente', fecha_vencimiento: '2020-01-05' },
    ],
    pagos: [{ id: 'pago-a', instancia_id: 'inst-a', monto_pagado: 1, url_comprobante: 'x' }],
    movimientos: [],
  };
}

describe('Aislamiento entre hogares', () => {
  let app: INestApplication;
  let url: string;
  const tablas: Tablas = {};

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [
        CategoriasController, GastosController, IngresosController, InstanciasController, LugaresController,
        MediosPagoController, ObligacionesController, PresupuestosController, ProductosController,
      ],
      providers: [
        CategoriasService, GastosService, IngresosService, InstanciasService, LugaresService, MediosPagoService,
        MovimientosService, ObligacionesService, PresupuestosService, ProductosService,
        { provide: SupabaseService, useValue: supabaseFalso(tablas) },
        { provide: APP_GUARD, useClass: AuthGuard },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
  });

  afterAll(() => app.close());
  beforeEach(() => Object.assign(tablas, datos()));

  function pedir(usuario: string, metodo: string, ruta: string, cuerpo?: object) {
    const form = cuerpo instanceof FormData;
    return fetch(url + ruta, {
      method: metodo,
      headers: {
        authorization: `Bearer ${usuario}`,
        ...(cuerpo && !form ? { 'content-type': 'application/json' } : {}),
      },
      body: form ? cuerpo : cuerpo && JSON.stringify(cuerpo),
    });
  }

  function comprobante(campos: Record<string, string>) {
    const form = new FormData();
    for (const [nombre, valor] of Object.entries(campos)) form.append(nombre, valor);
    form.append('comprobante', new Blob(['x'], { type: 'image/png' }), 'recibo.png');
    return form;
  }

  const ataques: [string, string, object?][] = [
    ['PATCH', '/categorias/cat-a', { nombre: 'x' }],
    ['DELETE', '/categorias/cat-a'],
    ['PATCH', '/categorias/cat-global', { nombre: 'x' }],
    ['DELETE', '/categorias/cat-global'],
    ['PATCH', '/lugares/lugar-a', { nombre: 'x' }],
    ['DELETE', '/lugares/lugar-a'],
    ['PATCH', '/medios-pago/medio-a', { nombre: 'x' }],
    ['DELETE', '/medios-pago/medio-a'],
    ['PATCH', '/ingresos/ingreso-a', { monto: 1 }],
    ['DELETE', '/ingresos/ingreso-a'],
    ['DELETE', '/presupuestos/presu-a'],
    ['GET', '/productos/prod-a/historico-precios'],
    ['PATCH', '/productos/prod-a', { nombre: 'x' }],
    ['DELETE', '/productos/prod-a'],
    ['GET', '/gastos/gasto-a'],
    ['PATCH', '/gastos/gasto-a', { montoTotal: 1, items: [] }],
    ['DELETE', '/gastos/gasto-a'],
    ['GET', '/instancias/inst-a'],
    ['DELETE', '/instancias/inst-a/pago/pago-a'],
    ['GET', '/obligaciones/obl-a'],
    ['PATCH', '/obligaciones/obl-a', { monto: 1 }],
    ['PATCH', '/obligaciones/obl-a/desactivar'],
    ['PATCH', '/obligaciones/obl-a/saldo', { saldoPendiente: 0 }],
    ['DELETE', '/obligaciones/obl-a'],
  ];

  // Se completan las filas a 3 valores: si falta el cuerpo, Jest pasa su
  // callback `done` en ese lugar.
  it.each(ataques.map(([metodo, ruta, cuerpo]) => [metodo, ruta, cuerpo] as const))('otro hogar no puede %s %s', async (metodo, ruta, cuerpo) => {
    const respuesta = await pedir(BETO, metodo, ruta, cuerpo);

    expect(respuesta.status).toBe(404);
    expect(tablas).toEqual(datos());
  });

  it('otro hogar no puede registrar un pago sobre la instancia', async () => {
    const respuesta = await pedir(BETO, 'POST', '/instancias/inst-a/pago',
      comprobante({ usuarioPagoId: BETO, fechaPago: '2026-01-01', montoPagado: '10' }));

    expect(respuesta.status).toBe(404);
    expect(tablas).toEqual(datos());
  });

  const gasto = { usuarioId: BETO, categoriaId: 'cat-b', descripcion: 'd', montoTotal: 1, fecha: '2026-01-01' };
  const ingreso = { usuarioId: BETO, descripcion: 'd', monto: 1, periodicidad: 'mensual', fechaInicio: '2026-01-01' };
  const obligacion = { categoriaId: 'cat-b', descripcion: 'd', monto: 1, recurrencia: 'mensual', fechaInicio: '2026-01-01' };

  it.each<[string, string, string, object]>([
    ['gasto con usuario ajeno', 'POST', '/gastos', { ...gasto, usuarioId: ANA }],
    ['gasto con categoria ajena', 'POST', '/gastos', { ...gasto, categoriaId: 'cat-a' }],
    ['gasto con lugar ajeno', 'POST', '/gastos', { ...gasto, lugarId: 'lugar-a' }],
    ['gasto con medio de pago ajeno', 'POST', '/gastos', { ...gasto, medioPagoId: 'medio-a' }],
    ['gasto con cuenta ajena', 'POST', '/gastos', { ...gasto, cuentaId: 'cuenta-a' }],
    ['gasto con producto ajeno', 'POST', '/gastos', { ...gasto, items: [{ productoId: 'prod-a', cantidad: 1, precioUnitario: 1 }] }],
    ['ingreso con usuario ajeno', 'POST', '/ingresos', { ...ingreso, usuarioId: ANA }],
    ['obligacion con categoria ajena', 'POST', '/obligaciones', { ...obligacion, categoriaId: 'cat-a' }],
    ['obligacion con responsable ajeno', 'POST', '/obligaciones', { ...obligacion, usuarioResponsableId: ANA }],
    ['presupuesto con categoria ajena', 'POST', '/presupuestos', { categoriaId: 'cat-a', periodo: '2026-01', montoPresupuestado: 1 }],
    ['producto con categoria ajena', 'POST', '/productos', { nombre: 'n', categoriaId: 'cat-a' }],
  ])('rechaza %s sin escribir nada', async (_caso, metodo, ruta, cuerpo) => {
    const respuesta = await pedir(BETO, metodo, ruta, cuerpo);

    expect(respuesta.status).toBe(400);
    expect(tablas).toEqual(datos());
  });

  it('rechaza un pago con cuenta ajena sin escribir nada', async () => {
    const respuesta = await pedir(BETO, 'POST', '/instancias/inst-b/pago',
      comprobante({ usuarioPagoId: BETO, fechaPago: '2026-01-01', montoPagado: '10', cuentaId: 'cuenta-a' }));

    expect(respuesta.status).toBe(400);
    expect(tablas).toEqual(datos());
  });

  it('acepta las categorias predeterminadas', async () => {
    const respuesta = await pedir(BETO, 'POST', '/gastos', { ...gasto, categoriaId: 'cat-global' });

    expect(respuesta.status).toBe(201);
  });

  it('generar instancias solo afecta al hogar de quien lo pide', async () => {
    const respuesta = await pedir(BETO, 'POST', '/obligaciones/generar-instancias');

    expect(respuesta.status).toBe(201);
    expect(tablas['obligacion_instancias'].filter((i) => i['obligacion_id'] === 'obl-a')).toHaveLength(1);
    expect(tablas['obligacion_instancias'].filter((i) => i['obligacion_id'] === 'obl-b').length).toBeGreaterThan(1);
  });

  it.each([
    ['GET', '/gastos/gasto-a'],
    ['GET', '/instancias/inst-a'],
    ['GET', '/obligaciones/obl-a'],
    ['GET', '/productos/prod-a/historico-precios'],
    ['DELETE', '/gastos/gasto-a'],
    ['DELETE', '/lugares/lugar-a'],
    ['DELETE', '/obligaciones/obl-a'],
    ['DELETE', '/instancias/inst-a/pago/pago-a'],
  ])('el propio hogar si puede %s %s', async (metodo, ruta) => {
    const respuesta = await pedir(ANA, metodo, ruta);

    expect(respuesta.status).toBe(200);
  });

  it('suma los pagos parciales como numeros', async () => {
    const pagar = (monto: string) =>
      pedir(BETO, 'POST', '/instancias/inst-b/pago',
        comprobante({ usuarioPagoId: BETO, fechaPago: '2026-01-01', montoPagado: monto }));
    const estado = () => tablas['obligacion_instancias'].find((i) => i['id'] === 'inst-b')?.['estado'];

    expect((await pagar('200000')).status).toBe(201);
    expect((await pagar('300000')).status).toBe(201);
    expect(estado()).toBe('pendiente');

    expect((await pagar('500000')).status).toBe(201);
    expect(estado()).toBe('pagado');
  });
});
