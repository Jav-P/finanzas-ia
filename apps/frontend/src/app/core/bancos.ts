// Bancos mas comunes: color de la ficha con la inicial (mientras no
// haya una imagen subida).
export interface Banco {
  nombre: string;
  color: string;
  letras: string;
}

export const BANCOS: Banco[] = [
  { nombre: 'Bancolombia', color: '#FDDA24', letras: 'B' },
  { nombre: 'Davivienda', color: '#ED1C27', letras: 'D' },
  { nombre: 'Nequi', color: '#200020', letras: 'N' },
  { nombre: 'Daviplata', color: '#E2231A', letras: 'DP' },
  { nombre: 'Banco de Bogotá', color: '#003DA5', letras: 'BB' },
  { nombre: 'BBVA', color: '#072146', letras: 'BV' },
  { nombre: 'Banco de Occidente', color: '#0B5CAB', letras: 'BO' },
  { nombre: 'Scotiabank Colpatria', color: '#EC111A', letras: 'SC' },
  { nombre: 'Lulo Bank', color: '#C6F432', letras: 'L' },
  { nombre: 'Nu', color: '#820AD1', letras: 'Nu' },
  { nombre: 'Efectivo', color: '#0B6B57', letras: '$' },
];

const PALETA = ['#5B3FD0', '#0E7490', '#0B6B57', '#B45309', '#9D174D', '#1D4ED8'];

export function fichaBanco(banco: string | null | undefined, nombre: string): { color: string; letras: string; texto: string } {
  const clave = (banco ?? '').trim();
  const conocido = BANCOS.find((b) => b.nombre.toLowerCase() === clave.toLowerCase());
  const base = conocido ?? {
    nombre: clave || nombre,
    color: PALETA[[...(clave || nombre)].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETA.length],
    letras: (clave || nombre).trim().slice(0, 2).toUpperCase() || '?',
  };
  const claro = ['#FDDA24', '#C6F432'].includes(base.color);
  return { color: base.color, letras: base.letras, texto: claro ? '#1A1A1A' : '#FFFFFF' };
}
