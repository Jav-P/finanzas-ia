// Proyeccion de lo que cobra cada corte de una tarjeta de credito:
// una compra entra al primer corte que cae en su fecha o despues, y si
// esta diferida a N cuotas aporta monto/N a ese corte y a los N-1
// siguientes.
export interface GastoTarjeta {
  fecha: string; // YYYY-MM-DD
  montoTotal: number;
  cuotas: number;
}

export interface CobroCorte {
  corte: string; // fecha del corte
  monto: number;
}

function indiceMes(fecha: string): number {
  const [a, m] = fecha.split('-').map(Number);
  return a * 12 + (m - 1);
}

function fechaDe(indice: number, dia: number): string {
  const anio = Math.floor(indice / 12);
  const mes = (indice % 12) + 1;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// Indice del mes del corte al que pertenece una fecha.
export function indiceCorte(fecha: string, diaCorte: number): number {
  const dia = Number(fecha.slice(8));
  return indiceMes(fecha) + (dia <= diaCorte ? 0 : 1);
}

export function proyectarCobros(gastos: GastoTarjeta[], diaCorte: number, hoy: string, cortes = 6): CobroCorte[] {
  const primero = indiceCorte(hoy, diaCorte);
  const montos = new Array<number>(cortes).fill(0);

  for (const g of gastos) {
    const cuotas = Math.max(1, g.cuotas || 1);
    const inicio = indiceCorte(g.fecha, diaCorte);
    const valorCuota = g.montoTotal / cuotas;
    for (let k = 0; k < cuotas; k++) {
      const i = inicio + k - primero;
      if (i >= 0 && i < cortes) montos[i] += valorCuota;
    }
  }
  return montos.map((m, i) => ({ corte: fechaDe(primero + i, diaCorte), monto: Math.round(m) }));
}
