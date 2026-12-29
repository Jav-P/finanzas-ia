import { Esquema, booleano, entero, fecha, id, lista, noNegativo, numero, opc, parcial, periodo, positivo, texto, ultimos4, uno } from './validar';

// Esquemas de los endpoints que mueven dinero.
const dia = opc(entero(1, 31));
const idOpc = opc(id);

export const gastoItem: Esquema = {
  productoId: id,
  cantidad: positivo,
  precioUnitario: noNegativo,
  calificacion: opc(entero(1, 5)),
};
export const crearGasto: Esquema = {
  usuarioId: id,
  categoriaId: id,
  lugarId: idOpc,
  medioPagoId: idOpc,
  cuentaId: idOpc,
  descripcion: texto(300),
  montoTotal: positivo,
  fecha,
  cuotas: opc(entero(1, 60)),
  items: opc(lista(gastoItem)),
};
export const editarGasto = parcial(crearGasto);

export const crearIngreso: Esquema = {
  usuarioId: id,
  descripcion: texto(200),
  monto: positivo,
  periodicidad: uno('unica', 'mensual'),
  diaPago: dia,
  fechaInicio: fecha,
  fondoTerceroId: idOpc,
};
export const editarIngreso = parcial(crearIngreso);

export const crearCuenta: Esquema = {
  nombre: texto(100, false),
  tipo: uno('efectivo', 'ahorros', 'bolsillo', 'tarjeta_credito', 'inversion', 'bien'),
  cuentaPadreId: idOpc,
  saldo: numero,
  moneda: opc(uno('COP', 'USD', 'EUR')),
  banco: opc(texto(100)),
  ultimos4: opc(ultimos4),
  cupoTotal: opc(noNegativo),
  diaCorte: dia,
  diaPago: dia,
};
export const editarCuenta: Esquema = {
  nombre: opc(texto(100, false)),
  banco: opc(texto(100)),
  ultimos4: opc(ultimos4),
  saldo: opc(numero),
  cupoTotal: opc(noNegativo),
  diaCorte: dia,
  diaPago: dia,
};

export const compraDivisa: Esquema = {
  moneda: uno('USD', 'EUR'),
  cantidad: positivo,
  tasa: opc(positivo),
  fecha,
  cuentaOrigenId: idOpc,
  cuentaDestinoId: idOpc,
};
export const ventaDivisa: Esquema = { ...compraDivisa, tasa: positivo };
export const tasaDivisa: Esquema = { valor: positivo };
export const corregirTasa: Esquema = { tasa: positivo };

export const transferencia: Esquema = {
  cuentaOrigenId: id,
  cuentaDestinoId: id,
  monto: positivo,
  montoDestino: opc(positivo),
  fecha,
  descripcion: opc(texto(300)),
};
export const confirmarIngreso: Esquema = { ingresoId: id, periodo, cuentaId: id, monto: positivo, fecha };
export const omitirIngreso: Esquema = { ingresoId: id, periodo };

export const crearFondoTercero: Esquema = {
  nombre: texto(100, false),
  montoEsperado: opc(noNegativo),
  diaPago: dia,
};
export const editarFondoTercero = parcial(crearFondoTercero);
export const movimientoTercero: Esquema = {
  tipo: uno('entrada', 'salida'),
  monto: positivo,
  fecha,
  descripcion: opc(texto(300)),
  cuentaId: idOpc,
};

export const crearObligacion: Esquema = {
  usuarioResponsableId: idOpc,
  categoriaId: id,
  descripcion: texto(200, false),
  monto: noNegativo,
  recurrencia: uno('unica', 'mensual', 'diaria'),
  diaVencimiento: dia,
  numeroCuotas: opc(entero(1, 600)),
  fechaInicio: fecha,
  montoVariable: opc(booleano),
  cadaMeses: opc(entero(1, 24)),
  fondoTerceroId: idOpc,
  banco: opc(texto(100)),
  tasaInteres: opc(noNegativo),
  saldoPendiente: opc(noNegativo),
};
export const editarObligacion = parcial(crearObligacion);
export const saldoCredito: Esquema = { saldoPendiente: noNegativo };

export const crearPresupuesto: Esquema = {
  categoriaId: id,
  periodo,
  montoPresupuestado: noNegativo,
  esFijo: opc(booleano),
};

export const crearCategoria: Esquema = { nombre: texto(100, false), color: opc(texto(20)) };
export const editarCategoria = parcial(crearCategoria);

// Gastos leidos de las notificaciones del banco (los manda la app de Android ya interpretados).
export const detectadoEntrada: Esquema = {
  idOrigen: texto(200, false),
  tipo: opc(uno('gasto', 'ingreso')),
  monto: positivo,
  moneda: opc(uno('COP', 'USD', 'EUR')),
  comercio: opc(texto(120)),
  ultimos4: opc(ultimos4),
  banco: opc(texto(60)),
  ocurridoEn: texto(40, false),
};
export const detectadosLote: Esquema = { items: lista(detectadoEntrada, 50) };
export const confirmarDetectado: Esquema = {
  categoriaId: opc(id),
  ingresoId: opc(id),
  periodo: opc(periodo),
  cuentaId: idOpc,
  descripcion: opc(texto(300, false)),
  fecha: opc(fecha),
};
