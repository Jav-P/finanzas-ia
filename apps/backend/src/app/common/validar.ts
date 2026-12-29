import { BadRequestException, PipeTransform } from '@nestjs/common';

// Validacion ligera de cuerpos JSON (los DTO son interfaces, no clases, asi que
// no se puede usar class-validator sin reescribirlos). Cada regla devuelve un
// mensaje de error o null. Solo se revisan los campos del esquema; los demas
// pasan igual. Los numeros aceptan texto numerico porque algunos formularios
// llegan por multipart.
export type Regla = (valor: unknown) => string | null;
export type Esquema = Record<string, Regla>;

const ID = /^[\w-]{1,64}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;
const MAX = 1e13;

const aNumero = (v: unknown): number =>
  typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;

export const id: Regla = (v) => (typeof v === 'string' && ID.test(v) ? null : 'debe ser un identificador válido');
export const texto = (max = 300, vacioOk = true): Regla => (v) =>
  typeof v !== 'string' ? 'debe ser texto' : v.length > max ? `no puede pasar de ${max} caracteres` : !vacioOk && !v.trim() ? 'no puede estar vacío' : null;
export const fecha: Regla = (v) => {
  if (typeof v !== 'string' || !FECHA.test(v)) return 'debe tener formato AAAA-MM-DD';
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? 'no es una fecha real' : null;
};
export const periodo: Regla = (v) => (typeof v === 'string' && PERIODO.test(v) ? null : 'debe tener formato AAAA-MM');
export const positivo: Regla = (v) => {
  const n = aNumero(v);
  return Number.isFinite(n) && n > 0 && n <= MAX ? null : 'debe ser un número mayor a cero';
};
export const noNegativo: Regla = (v) => {
  const n = aNumero(v);
  return Number.isFinite(n) && n >= 0 && n <= MAX ? null : 'debe ser un número igual o mayor a cero';
};
export const numero: Regla = (v) => {
  const n = aNumero(v);
  return Number.isFinite(n) && Math.abs(n) <= MAX ? null : 'debe ser un número';
};
export const entero = (min: number, max: number): Regla => (v) => {
  const n = aNumero(v);
  return Number.isInteger(n) && n >= min && n <= max ? null : `debe ser un entero entre ${min} y ${max}`;
};
export const ultimos4: Regla = (v) => (typeof v === 'string' && /^\d{4}$/.test(v) ? null : 'deben ser 4 dígitos');
export const booleano: Regla = (v) => (typeof v === 'boolean' ? null : 'debe ser verdadero o falso');
export const uno = (...opciones: string[]): Regla => (v) =>
  typeof v === 'string' && opciones.includes(v) ? null : `debe ser uno de: ${opciones.join(', ')}`;
export const lista = (item: Esquema, max = 200): Regla => (v) => {
  if (!Array.isArray(v)) return 'debe ser una lista';
  if (v.length > max) return `no puede tener más de ${max} elementos`;
  for (const [i, el] of v.entries()) {
    const error = revisar(el, item);
    if (error) return `elemento ${i + 1}: ${error}`;
  }
  return null;
};
// El campo puede faltar o venir null.
export const opc = (regla: Regla): Regla => (v) => (v === undefined || v === null ? null : regla(v));

export function parcial(esquema: Esquema): Esquema {
  return Object.fromEntries(Object.entries(esquema).map(([k, r]) => [k, opc(r)]));
}

export function revisar(cuerpo: unknown, esquema: Esquema): string | null {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) return 'el cuerpo de la solicitud no es válido';
  const obj = cuerpo as Record<string, unknown>;
  for (const [campo, regla] of Object.entries(esquema)) {
    const valor = obj[campo];
    if (valor === undefined || valor === null) {
      // opc() acepta null/undefined; si la regla no los acepta es requerido.
      if (regla(valor) === null) continue;
      return `${campo} es requerido`;
    }
    const error = regla(valor);
    if (error) return `${campo} ${error}`;
  }
  return null;
}

export const validar = (esquema: Esquema): PipeTransform => ({
  transform(valor: unknown) {
    const error = revisar(valor, esquema);
    if (error) throw new BadRequestException(error);
    return valor;
  },
});
