// Tipos compartidos entre frontend (Angular) y backend (NestJS),
// reflejando el esquema de supabase/migrations/*_init_schema.sql.

export type Recurrencia = 'unica' | 'mensual';
// 'diaria' es solo para probar el generador de instancias en dias en
// vez de esperar un mes calendario; no tiene sentido para ingresos.
export type RecurrenciaObligacion = Recurrencia | 'diaria';
export type EstadoInstancia = 'pendiente' | 'pagado' | 'vencido';

export interface Hogar {
  id: string;
  nombre: string;
  createdAt: string;
}

export interface Usuario {
  id: string;
  hogarId: string | null; // null = registrado pero sin hogar (pendiente de crear uno o aceptar invitacion)
  nombre: string;
  email: string;
  createdAt: string;
}

// --- Auth / invitaciones ---

// El front nunca habla con Supabase Auth directo: todo signUp/signIn/
// refresh pasa por estos endpoints del backend.
export interface CredencialesDto {
  email: string;
  password: string;
}

export interface RefrescarSesionDto {
  refreshToken: string;
}

export interface CambiarPasswordDto {
  passwordActual: string;
  passwordNueva: string;
}

export interface OlvidePasswordDto {
  email: string;
}

export interface RestablecerPasswordDto {
  token: string;
  passwordNueva: string;
}

export interface SesionAuth {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch seconds (UTC)
}

export interface CompletarRegistroDto {
  nombre: string;
  nombreHogar?: string; // requerido si no viene invitacionToken
  invitacionToken?: string; // si viene, el usuario queda sin hogar hasta aceptar
}

export interface CompletarRegistroResultado {
  usuario: Usuario;
  hogar: Hogar | null; // null si vino de invitacion (pendiente de aceptar)
}

export type EstadoInvitacion = 'pendiente' | 'aceptada' | 'rechazada';

export interface Invitacion {
  id: string;
  hogarId: string;
  token: string;
  email: string | null; // null = link generico para compartir a mano
  estado: EstadoInvitacion;
  invitadoPor: string;
  createdAt: string;
}

export interface CreateInvitacionDto {
  email?: string; // si viene, se manda un correo; si no, solo se genera el link
}

export interface InvitacionCreada extends Invitacion {
  link: string;
  emailEnviado: boolean;
}

// Lo que ve quien todavia no se registro, antes de crear su cuenta.
export interface InvitacionPublica {
  hogarNombre: string;
  email: string | null;
  estado: EstadoInvitacion;
}

export interface Categoria {
  id: string;
  hogarId: string | null; // null = categoria global/seed
  nombre: string;
  color: string | null;
  createdAt: string;
}

export interface Obligacion {
  id: string;
  hogarId: string;
  usuarioResponsableId: string | null; // null = compartida
  categoriaId: string;
  descripcion: string;
  monto: number;
  recurrencia: RecurrenciaObligacion;
  diaVencimiento: number | null; // solo si recurrencia = 'mensual'
  numeroCuotas: number | null; // solo si recurrencia != 'unica'; null = indefinida
  fechaInicio: string;
  activa: boolean;
  fondoTerceroId: string | null; // se paga con dinero de un tercero
  montoVariable: boolean; // el monto es un estimado; el real se pone al pagar
  cadaMeses: number; // cada cuantos meses se repite (1 = mensual)
  banco: string | null; // solo si es un credito
  tasaInteres: number | null; // tasa efectiva anual (%), solo si es un credito
  saldoPendiente: number | null; // se actualiza a mano, no se calcula
  saldoActualizadoEn: string | null;
  createdAt: string;
}

export interface ObligacionInstancia {
  id: string;
  obligacionId: string;
  periodo: string;
  fechaVencimiento: string;
  monto: number;
  estado: EstadoInstancia;
  createdAt: string;
}

export interface Pago {
  id: string;
  instanciaId: string;
  usuarioPagoId: string;
  fechaPago: string;
  montoPagado: number;
  urlComprobante: string | null; // null = se marco como pagado sin foto
  cuentaId: string | null; // cuenta de la que salio la plata, si se registro
  cuotas: number; // en cuantas cuotas, si se pago con tarjeta de credito
  createdAt: string;
}

// Instancia enriquecida con los datos que necesita el dashboard/detalle,
// sin depender de resource embedding de PostgREST (no hay FKs en el schema).
// El pago se puede dividir en varios comprobantes (parciales); "pagos"
// trae todos los registrados hasta ahora, y totalPagado/saldoPendienteDePago
// ya vienen sumados para no repetir esa cuenta en cada pantalla.
export interface InstanciaConDetalle extends ObligacionInstancia {
  obligacion: Obligacion;
  categoria: Categoria;
  pagos: Pago[];
  totalPagado: number;
  saldoPendienteDePago: number; // monto - totalPagado, nunca negativo
}

export interface CreateCategoriaDto {
  nombre: string;
  color?: string | null;
}

export type UpdateCategoriaDto = Partial<CreateCategoriaDto>;

export interface CreateObligacionDto {
  usuarioResponsableId?: string | null;
  categoriaId: string;
  descripcion: string;
  monto: number;
  recurrencia: RecurrenciaObligacion;
  diaVencimiento?: number | null;
  numeroCuotas?: number | null;
  fechaInicio: string;
  montoVariable?: boolean;
  cadaMeses?: number;
  fondoTerceroId?: string | null;
  banco?: string | null;
  tasaInteres?: number | null;
  saldoPendiente?: number | null;
}

export type UpdateObligacionDto = Partial<CreateObligacionDto>;

export interface ActualizarSaldoCreditoDto {
  saldoPendiente: number;
}

export interface GenerarInstanciasResultado {
  obligacionesRevisadas: number;
  instanciasCreadas: number;
  instanciasAjustadas?: number; // cuotas sin pagar a las que se les corrigio la fecha
}

// Una obligacion se considera "credito" cuando tiene banco asignado.
export interface CreditoResumen {
  obligacionId: string;
  descripcion: string;
  categoriaNombre: string;
  banco: string | null;
  tasaInteres: number | null;
  montoCuota: number;
  numeroCuotas: number | null;
  cuotasPagadas: number;
  cuotasRestantes: number | null; // null = indefinida (sin numeroCuotas)
  proximaFechaVencimiento: string | null;
  activa: boolean;
  saldoPendiente: number | null;
  saldoActualizadoEn: string | null;
}

export interface RegistrarPagoDto {
  usuarioPagoId: string;
  fechaPago: string;
  montoPagado: number;
  cuentaId?: string | null;
  cuotas?: number; // solo si se paga con tarjeta de credito
}

// --- Fase 2: ingresos, gastos variables, presupuestos ---

export interface Ingreso {
  id: string;
  hogarId: string;
  usuarioId: string;
  descripcion: string;
  monto: number;
  periodicidad: Recurrencia;
  diaPago: number | null; // solo si periodicidad = 'mensual'
  fechaInicio: string;
  activo: boolean;
  fondoTerceroId: string | null; // si es plata de un tercero (no cuenta como ingreso del hogar)
  createdAt: string;
}

export interface CreateIngresoDto {
  usuarioId: string;
  descripcion: string;
  monto: number;
  periodicidad: Recurrencia;
  diaPago?: number | null;
  fechaInicio: string;
  fondoTerceroId?: string | null;
}

export type UpdateIngresoDto = Partial<CreateIngresoDto>;

export interface BalancePersona {
  usuarioId: string;
  nombre: string;
  ingresos: number;
  obligaciones: number;
  gastos: number;
  saldo: number;
}

export interface Balance {
  periodo: string;
  ingresos: number;
  obligaciones: number;
  gastos: number;
  saldo: number;
  // El sueldo de "periodo" se cobra a fin de mes y cubre las
  // obligaciones fijas del mes SIGUIENTE (los vencimientos caen apenas
  // despues del pago). obligacionesProyectadas es de este periodo
  // siguiente, no de "periodo".
  periodoObligacionesProyectadas: string;
  // Cuanto de los presupuestos de "periodo" (no de periodoObligacionesProyectadas:
  // los presupuestos se pagan con tarjeta de credito DURANTE el mes y esa
  // tarjeta se salda con el sueldo de ese mismo mes) ya se "usa": el
  // gasto real donde ya se registro, o el monto presupuestado como
  // simulacion mientras no se registre un gasto real en esa categoria.
  presupuestado: number;
  // Total de obligaciones fijas activas que aplican a
  // periodoObligacionesProyectadas, simulado al 100% (monto completo de
  // la plantilla), sin depender de que ya exista una instancia generada
  // para ese mes.
  obligacionesProyectadas: number;
  // ingresos (de "periodo") - obligacionesProyectadas (del mes
  // siguiente) - presupuestado (de "periodo"): lo que queda del sueldo
  // de este periodo despues de cubrir, al 100%, las obligaciones fijas
  // del mes siguiente y los presupuestos (tarjeta de credito) de este
  // mismo mes, y por lo tanto lo que se podria destinar a abonar
  // creditos/tarjetas extra.
  disponibleParaCreditos: number;
  porUsuario: BalancePersona[];
}

export type TipoMedioPago = 'efectivo' | 'debito' | 'credito' | 'transferencia';

export interface MedioPago {
  id: string;
  hogarId: string;
  nombre: string;
  tipo: TipoMedioPago;
  createdAt: string;
}

export interface CreateMedioPagoDto {
  nombre: string;
  tipo: TipoMedioPago;
}

export type UpdateMedioPagoDto = Partial<CreateMedioPagoDto>;

export interface SaludFinanciera {
  // Meses que el disponible (efectivo + ahorros + bolsillos) alcanzaria
  // para cubrir obligaciones fijas + presupuestos si se dejara de
  // recibir ingresos. Null si no hay gasto fijo mensual con que dividir.
  colchonMeses: number | null;
  // Lo mismo que Balance.disponibleParaCreditos, para tenerlo junto a
  // los demas indicadores de salud financiera.
  capacidadInversionMensual: number;
  // Cuotas mensuales de creditos activos / ingresos del periodo (0-1+).
  // Null si no hay ingresos registrados.
  nivelEndeudamiento: number | null;
  // Tasa E.A. promedio de los creditos activos, ponderada por su saldo
  // pendiente (o su cuota si no tienen saldo registrado). Null si
  // ningun credito activo tiene tasa registrada.
  costoDeudaPromedio: number | null;
}

// --- Cuentas y patrimonio ---

export type TipoCuenta = 'efectivo' | 'ahorros' | 'bolsillo' | 'tarjeta_credito' | 'inversion' | 'bien';
export type Moneda = 'COP' | 'USD' | 'EUR';

export interface Cuenta {
  id: string;
  hogarId: string;
  nombre: string;
  tipo: TipoCuenta;
  cuentaPadreId: string | null; // solo bolsillos: la cuenta de ahorros de la que cuelgan
  saldo: number; // en tarjeta_credito es lo que se debe
  saldoActualizadoEn: string;
  moneda: Moneda;
  // Solo tiene sentido para tipo = 'tarjeta_credito':
  cupoTotal: number | null;
  diaCorte: number | null; // dia del mes en que corta el ciclo (1-28)
  diaPago: number | null; // dia del mes limite para pagar (1-28)
  banco: string | null;
  ultimos4: string | null; // ultimos 4 digitos de la tarjeta/cuenta, para reconocer los movimientos del banco
  logoUrl: string | null;
  createdAt: string;
}

export interface CreateCuentaDto {
  nombre: string;
  tipo: TipoCuenta;
  cuentaPadreId?: string | null;
  saldo: number;
  moneda?: Moneda;
  banco?: string | null;
  ultimos4?: string | null;
  cupoTotal?: number | null;
  diaCorte?: number | null;
  diaPago?: number | null;
}

export interface UpdateCuentaDto {
  nombre?: string;
  banco?: string | null;
  ultimos4?: string | null;
  saldo?: number;
  cupoTotal?: number | null;
  diaCorte?: number | null;
  diaPago?: number | null;
}

export interface Patrimonio {
  disponible: number; // efectivo + ahorros + bolsillos (COP), sin el dinero de terceros
  dineroDeTerceros: number; // plata en las cuentas que no es del hogar (ya descontada)
  inversiones: number;
  bienes: number;
  deudaTarjetas: number;
  deudaCreditos: number; // saldo pendiente registrado de los creditos activos
  creditosSinSaldo: number; // creditos activos sin saldo registrado: no suman a la deuda
  patrimonioNeto: number;
}

// Cupo disponible de una tarjeta y sus proximas fechas de corte/pago,
// calculadas a partir de diaCorte/diaPago (ver TarjetasService).
export interface TarjetaCiclo {
  cuentaId: string;
  cupoTotal: number | null;
  cupoDisponible: number | null;
  proximaFechaCorte: string | null;
  proximaFechaPago: string | null;
  // Lo que cobra cada uno de los proximos cortes (compras del ciclo + cuotas).
  cobros: { corte: string; monto: number }[];
}

export interface TasaCambio {
  fecha: string;
  moneda: 'USD' | 'EUR';
  valorCop: number;
}

// --- Movimientos entre cuentas ---
// La plata sale de cuentaOrigen y entra a cuentaDestino. En una tarjeta
// de credito (cuyo saldo es deuda) lo que sale es una compra y lo que
// entra es un pago.

export type TipoMovimiento = 'ingreso' | 'gasto' | 'pago_obligacion' | 'transferencia' | 'ajuste';

export interface Movimiento {
  id: string;
  hogarId: string;
  fecha: string;
  tipo: TipoMovimiento;
  cuentaOrigenId: string | null;
  cuentaDestinoId: string | null;
  monto: number;
  montoDestino: number | null; // solo transferencias entre monedas distintas
  descripcion: string;
  gastoId: string | null;
  pagoId: string | null;
  ingresoId: string | null;
  createdAt: string;
}

export interface TransferenciaDto {
  cuentaOrigenId: string;
  cuentaDestinoId: string;
  monto: number;
  montoDestino?: number | null;
  fecha: string;
  descripcion?: string;
}

// Un ingreso recurrente cuyo dia de pago ya llego y que falta confirmar.
export interface IngresoPendiente {
  ingresoId: string;
  usuarioId: string;
  descripcion: string;
  periodo: string; // YYYY-MM
  fechaEsperada: string;
  monto: number;
}

export interface ConfirmarIngresoDto {
  ingresoId: string;
  periodo: string; // YYYY-MM
  cuentaId: string;
  monto: number;
  fecha: string;
}

export interface OmitirIngresoDto {
  ingresoId: string;
  periodo: string; // YYYY-MM
}

export interface PatrimonioMes {
  periodo: string; // YYYY-MM
  disponible: number;
  inversiones: number;
  bienes: number;
  deudas: number;
  patrimonioNeto: number;
}

export interface Lugar {
  id: string;
  hogarId: string;
  nombre: string;
  createdAt: string;
}

export interface CreateLugarDto {
  nombre: string;
}

export type UpdateLugarDto = Partial<CreateLugarDto>;

export interface Producto {
  id: string;
  hogarId: string;
  categoriaId: string | null;
  nombre: string;
  createdAt: string;
}

export interface CreateProductoDto {
  categoriaId?: string | null;
  nombre: string;
}

export type UpdateProductoDto = Partial<CreateProductoDto>;

export interface GastoItem {
  id: string;
  gastoId: string;
  productoId: string;
  cantidad: number;
  precioUnitario: number;
  calificacion: number | null; // 1-5
  createdAt: string;
}

export interface CreateGastoItemDto {
  productoId: string;
  cantidad: number;
  precioUnitario: number;
  calificacion?: number | null;
}

export interface Gasto {
  id: string;
  hogarId: string;
  usuarioId: string;
  categoriaId: string;
  lugarId: string | null;
  medioPagoId: string | null;
  descripcion: string;
  montoTotal: number;
  fecha: string;
  urlComprobante: string | null;
  cuentaId: string | null; // cuenta de la que salio la plata, si se registro
  cuotas: number; // en cuantas cuotas se paga (solo con tarjeta de credito; 1 = de contado)
  createdAt: string;
}

export interface CreateGastoDto {
  usuarioId: string;
  categoriaId: string;
  lugarId?: string | null;
  medioPagoId?: string | null;
  cuentaId?: string | null;
  descripcion: string;
  montoTotal: number;
  fecha: string;
  cuotas?: number;
  items?: CreateGastoItemDto[];
}

export interface GastoConItems extends Gasto {
  items: GastoItem[];
}

// Si se incluye "items", reemplaza por completo los items existentes
// del gasto; si se omite, los items actuales quedan sin tocar.
export type UpdateGastoDto = Partial<CreateGastoDto>;

export interface Presupuesto {
  id: string;
  hogarId: string;
  categoriaId: string;
  periodo: string;
  montoPresupuestado: number;
  esFijo: boolean; // true = se repite todos los meses desde `periodo` en adelante
  createdAt: string;
}

export interface CreatePresupuestoDto {
  categoriaId: string;
  periodo: string;
  montoPresupuestado: number;
  esFijo?: boolean;
}

export interface PresupuestoResumenItem {
  categoriaId: string;
  categoriaNombre: string;
  presupuestado: number;
  gastado: number;
  diferencia: number; // presupuestado - gastado (negativo = te pasaste)
  esFijo: boolean;
  // id del presupuesto que efectivamente aplica a este mes (exacto o
  // heredado de uno fijo); null si la categoria no tiene presupuesto.
  presupuestoId: string | null;
}

// --- Analisis (graficas: que es lo mas caro, combinando obligaciones
// fijas del mes siguiente + presupuestos del mes actual, igual que el
// plan del mes) ---

export interface CategoriaCosto {
  categoriaId: string;
  categoriaNombre: string;
  obligaciones: number; // parte fija (creditos, arriendo, etc.)
  presupuesto: number; // parte variable (real donde ya hay gasto, simulado en lo demas)
  total: number; // obligaciones + presupuesto
}

export interface HistoricoPrecioItem {
  fecha: string;
  lugarId: string | null;
  lugarNombre: string | null;
  cantidad: number;
  precioUnitario: number;
}

// --- Recomendaciones (motor de reglas sobre el balance/plan del mes) ---

export type SeveridadRecomendacion = 'critico' | 'alerta' | 'info';

export interface Recomendacion {
  id: string;
  severidad: SeveridadRecomendacion;
  titulo: string;
  detalle: string;
}

// --- OCR (Claude API) ---
// Resultados "borrador": no se guardan solos, el usuario los revisa y
// confirma antes de persistirlos via los endpoints normales (POST
// /gastos, etc).

export interface FacturaOcrItem {
  productoNombre: string;
  cantidad: number;
  precioUnitario: number;
}

export interface FacturaOcrResultado {
  lugarNombre: string | null;
  fecha: string | null; // YYYY-MM-DD
  montoTotal: number | null;
  items: FacturaOcrItem[];
}

export interface ExtractoTransaccion {
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number;
}

export interface ExtractoOcrResultado {
  transacciones: ExtractoTransaccion[];
}

export interface ComprobantePagoOcrResultado {
  fecha: string | null; // YYYY-MM-DD
  monto: number | null;
}

export type MonedaExtranjera = 'USD' | 'EUR';

export interface DivisaLote {
  id: string;
  moneda: MonedaExtranjera;
  cantidad: number;
  restante: number;
  tasa: number | null; // COP pagados por unidad; null si no se recuerda
  fecha: string;
  valorActual: number; // restante x tasa de hoy, en COP
  pagado: number; // restante x tasa de compra, en COP
  resultado: number; // valorActual - pagado (0 si no hay tasa de compra)
}

export interface DivisaVenta {
  id: string;
  moneda: MonedaExtranjera;
  cantidad: number;
  tasa: number;
  fecha: string;
  resultado: number; // ganancia (+) o perdida (-) realizada, en COP
}

export interface DivisaResumen {
  moneda: MonedaExtranjera;
  tasaActual: number;
  tasaManual: boolean; // true si es la TRM que puso el hogar para hoy
  cantidad: number; // lo que se tiene hoy
  cantidadSinTasa: number; // parte de la cantidad sin tasa de compra
  pagado: number;
  valorActual: number;
  resultado: number;
}

export interface Divisas {
  resumen: DivisaResumen[];
  lotes: DivisaLote[];
  ventas: DivisaVenta[];
  resultadoRealizado: number;
}

export interface CompraDivisaDto {
  moneda: MonedaExtranjera;
  cantidad: number;
  tasa?: number | null; // null/omitida: no se recuerda la TRM de compra
  fecha: string;
  cuentaOrigenId?: string | null; // cuenta en COP de donde sale la plata
  cuentaDestinoId?: string | null; // cuenta en la divisa a donde llega
}

export interface VentaDivisaDto {
  moneda: MonedaExtranjera;
  cantidad: number;
  tasa: number;
  fecha: string;
  cuentaOrigenId?: string | null; // cuenta en la divisa de donde sale
  cuentaDestinoId?: string | null; // cuenta en COP a donde llega
}

// Dinero de terceros: plata en nuestras cuentas que no nos pertenece.
export interface FondoTercero {
  id: string;
  nombre: string;
  montoEsperado: number | null; // entrada fija mensual
  diaPago: number | null;
  activo: boolean;
  saldo: number; // entradas - salidas: lo que estamos guardando
  entradasMes: number;
  pendienteMes: boolean; // hay monto esperado y no se ha registrado la entrada del mes
}

export interface MovimientoTercero {
  id: string;
  fondoId: string;
  tipo: 'entrada' | 'salida';
  monto: number;
  fecha: string;
  descripcion: string;
  cuentaId: string | null;
}

export interface CreateFondoTerceroDto {
  nombre: string;
  montoEsperado?: number | null;
  diaPago?: number | null;
}

export interface CreateMovimientoTerceroDto {
  tipo: 'entrada' | 'salida';
  monto: number;
  fecha: string;
  descripcion?: string;
  cuentaId?: string | null; // si se pone, tambien mueve el saldo de esa cuenta
}

// Gasto leido de una notificacion del banco, pendiente de confirmar.
export interface MovimientoDetectado {
  id: string;
  tipo: 'gasto' | 'ingreso';
  monto: number;
  moneda: Moneda;
  comercio: string | null;
  ultimos4: string | null;
  cuentaId: string | null; // cuenta que coincide con los ultimos 4 digitos, si hay una
  banco: string | null;
  ocurridoEn: string;
}

// Lo unico que sale del celular: los datos ya interpretados, nunca el texto de la notificacion.
export interface DetectadoEntradaDto {
  idOrigen: string;
  tipo?: 'gasto' | 'ingreso'; // por defecto gasto
  monto: number;
  moneda?: Moneda;
  comercio?: string | null;
  ultimos4?: string | null;
  banco?: string | null;
  ocurridoEn: string;
}

export interface ConfirmarDetectadoDto {
  categoriaId?: string; // obligatoria en gastos
  // Solo ingresos: si es uno de los ingresos esperados (sueldo, etc.) se confirma ese; si no, entra como ingreso suelto.
  ingresoId?: string;
  periodo?: string; // YYYY-MM, junto con ingresoId
  cuentaId?: string | null; // obligatoria en ingresos
  descripcion?: string;
  fecha?: string;
}
