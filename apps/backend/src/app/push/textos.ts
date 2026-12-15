export function textoVencimiento(dias: number): string {
  if (dias <= 0) return 'vence hoy';
  if (dias === 1) return 'vence mañana';
  return `vence en ${dias} días`;
}

export function pesos(monto: number): string {
  return '$' + Math.round(monto).toLocaleString('es-CO');
}
