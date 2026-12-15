const ZONA = 'America/Bogota';

export function hoyIso(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
}

export function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + dias);
  return d.toLocaleDateString('en-CA');
}

// Dias desde hoy hasta la fecha (negativo = ya paso).
export function diasHasta(iso: string): number {
  const a = new Date(hoyIso() + 'T12:00:00').getTime();
  const b = new Date(iso + 'T12:00:00').getTime();
  return Math.round((b - a) / 86_400_000);
}

export function textoVence(iso: string): { texto: string; tono: 'rojo' | 'ambar' | 'neutro' } {
  const d = diasHasta(iso);
  if (d < -1) return { texto: `Venció hace ${-d} días`, tono: 'rojo' };
  if (d === -1) return { texto: 'Venció ayer', tono: 'rojo' };
  if (d === 0) return { texto: 'Vence hoy', tono: 'ambar' };
  if (d === 1) return { texto: 'Vence mañana', tono: 'ambar' };
  return { texto: `En ${d} días`, tono: 'neutro' };
}

export function nombreMesActual(): string {
  const mes = new Date().toLocaleDateString('es-CO', { month: 'long', timeZone: ZONA });
  return mes.charAt(0).toUpperCase() + mes.slice(1);
}

export function periodoActual(): string {
  return hoyIso().slice(0, 7);
}

export function fechaLarga(): string {
  const t = new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
