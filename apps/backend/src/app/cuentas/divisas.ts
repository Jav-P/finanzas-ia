// Calculo puro de las ventas de divisas: consume los lotes mas viejos
// primero (FIFO) y devuelve la ganancia o perdida realizada en COP.
export interface LoteFifo {
  id: string;
  restante: number;
  tasa: number | null; // null: no se sabe a cuanto se compro
}

export interface ResultadoFifo {
  resultado: number;
  consumos: { id: string; restante: number }[];
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export function venderFifo(lotes: LoteFifo[], cantidad: number, tasaVenta: number): ResultadoFifo {
  const disponible = lotes.reduce((s, l) => s + l.restante, 0);
  if (cantidad > disponible + 1e-9) throw new Error('No tienes tantas divisas para vender');

  let falta = cantidad;
  let resultado = 0;
  const consumos: { id: string; restante: number }[] = [];
  for (const lote of lotes) {
    if (falta <= 0) break;
    const usar = Math.min(lote.restante, falta);
    // Sin tasa de compra no se puede calcular ganancia: aporta 0.
    if (lote.tasa != null) resultado += usar * (tasaVenta - lote.tasa);
    consumos.push({ id: lote.id, restante: redondear(lote.restante - usar) });
    falta -= usar;
  }
  return { resultado: redondear(resultado), consumos };
}
