// Interpreta el texto de una notificacion del banco EN EL CELULAR. El texto nunca se envia al
// servidor: solo salen los datos que devuelve esta funcion (monto, comercio, ultimos 4 digitos).
// Si el mensaje no es un gasto (clave, promocion, abono, rechazo...) devuelve null.

export interface GastoInterpretado {
  monto: number;
  moneda: 'COP' | 'USD' | 'EUR';
  comercio: string | null;
  ultimos4: string | null;
}

const NO_ES_GASTO =
  /\b(rechazad[ao]|declinad[ao]|no (fue )?(aprobad|autorizad|exitos)[ao]|fallid[ao]|fall[oó]|no se pudo|reversad[ao]|reverso|devoluci[oó]n|reembolso)\b|\bclave (din[aá]mica|temporal)|\bc[oó]digo\b|\bOTP\b|pago (de|a) (tu |su )?(tarjeta|cr[eé]dito|obligaci[oó]n)|pago recibido|abono a (tu |su )?(tarjeta|cr[eé]dito)/i;
const INGRESO = /\b(recibiste|te (lleg[oó]|llegaron|consignaron|abonaron|enviaron)|abono|consignaci[oó]n|dep[oó]sito|ingreso|te pagaron|reembolso)\b/i;
const GASTO =
  /\b(compraste|compra|pagaste|pago|retiraste|retiro|avance|d[eé]bito|cargo|transferiste|transferencia|enviaste|env[ií]o|consumo|se realiz[oó]|realizaste|usaste|recarga)\b/i;

// Quita separadores de miles y deja el punto como decimal.
export function aNumero(crudo: string): number {
  let t = crudo.replace(/[^\d.,]/g, '');
  const punto = t.lastIndexOf('.');
  const coma = t.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) {
    // El ultimo separador es el decimal; el otro agrupa miles.
    const decimal = punto > coma ? '.' : ',';
    const miles = decimal === '.' ? ',' : '.';
    t = t.split(miles).join('').replace(decimal, '.');
  } else if (punto >= 0 || coma >= 0) {
    const sep = punto >= 0 ? '.' : ',';
    const partes = t.split(sep);
    const ultimo = partes[partes.length - 1];
    // "50.000" o "1.234.567" son miles; "12,5" o "50.25" son decimales.
    if (partes.length > 2 || ultimo.length === 3) t = partes.join('');
    else t = partes.join('.');
  }
  return Number(t);
}

function moneda(texto: string): GastoInterpretado['moneda'] {
  if (/\bUSD\b|US\$|d[oó]lar/i.test(texto)) return 'USD';
  if (/\bEUR\b|€|euro/i.test(texto)) return 'EUR';
  return 'COP';
}

function monto(texto: string): number | null {
  // $50.000 · $ 50.000 · COP 50.000 · COP$50.000 · USD 12.50
  const m = texto.match(/(?:COP|USD|EUR|US\$|\$|€)\s*\$?\s*(\d[\d.,]*)/i) ?? texto.match(/(\d[\d.,]*)\s*(?:COP|USD|EUR|pesos)\b/i);
  if (!m) return null;
  const n = aNumero(m[1].replace(/[.,]+$/, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function ultimosCuatro(texto: string): string | null {
  const patrones = [
    /(?:terminad[ao]\s+en|termina\s+en|final\s+|finalizad[ao]\s+en)\s*\*?\s*(\d{4})\b/i,
    /(?:T\.?\s?(?:Cred|Deb|Credito|Débito|Crédito)\.?|tarjeta|tarj\.?|cuenta|cta\.?|TC|TD)\s*(?:de\s+\w+\s+)?[*xX•·.]+\s*(\d{4})\b/i,
    /[*xX•·]{1,}\s*(\d{4})\b/,
  ];
  for (const p of patrones) {
    const m = texto.match(p);
    if (m) return m[1];
  }
  return null;
}

function nombrePropio(t: string): string {
  const limpio = t.replace(/\s+/g, ' ').trim();
  // "EXITO WILSON" -> "Exito Wilson"; lo que ya viene en minusculas/mixto se respeta.
  if (limpio !== limpio.toUpperCase()) return limpio;
  return limpio.toLowerCase().replace(/(^|[\s\-/&.])(\p{L})/gu, (_t, a: string, b: string) => a + b.toUpperCase());
}

function comercio(texto: string): string | null {
  const corte =
    '(?=\\s+(?:con|usando|el|la|a las|desde|por|T\\.?\\s?(?:Cred|Deb)|tarjeta|tarj|cuenta|cta|TC|TD|terminad|\\d{1,2}[/\\-]\\d{1,2})\\b|\\s*[*•]|[,;]|\\.(?:\\s|$)|$)';
  const patrones = [
    new RegExp(`\\ben\\s+(?!tu\\b|su\\b|la cuenta\\b|tarjeta\\b)([\\p{L}\\d][^,;*•\\n]*?)${corte}`, 'iu'),
    new RegExp(`\\ba\\s+(?!tu\\b|su\\b|las\\b|la cuenta\\b)([\\p{L}\\d][^,;*•\\n]*?)${corte}`, 'iu'),
    /\bcomercio[:\s]+([^,;\n]+?)(?:\.|,|;|$)/i,
  ];
  for (const p of patrones) {
    const m = texto.match(p);
    const v = m?.[1]?.trim();
    // Descarta capturas que son horas, montos o muy cortas.
    if (v && v.length >= 2 && !/^\$/.test(v) && !/^\d+([:.,]\d+)*$/.test(v)) return nombrePropio(v).slice(0, 80);
  }
  return null;
}

export function interpretarGasto(titulo: string, texto: string): GastoInterpretado | null {
  const todo = `${titulo ?? ''}. ${texto ?? ''}`.replace(/\s+/g, ' ').trim();
  if (!todo || NO_ES_GASTO.test(todo)) return null;
  if (INGRESO.test(todo) && !/\b(compraste|compra|pagaste|retiraste|transferiste|enviaste)\b/i.test(todo)) return null;
  if (!GASTO.test(todo)) return null;
  const valor = monto(todo);
  if (valor == null) return null;
  return { monto: valor, moneda: moneda(todo), comercio: comercio(todo), ultimos4: ultimosCuatro(todo) };
}

// ---- Ingresos: plata que llega a la cuenta ----

export interface IngresoInterpretado {
  monto: number;
  moneda: GastoInterpretado['moneda'];
  // Quien la envio, si el mensaje lo dice ("de Maria Lopez").
  origen: string | null;
  ultimos4: string | null;
}

const ES_INGRESO =
  /\b(recibiste|te (lleg[oó]|llegaron|consignaron|abonaron|enviaron|transfirieron|pagaron)|consignaci[oó]n|dep[oó]sito|abono|recibimos|se (acredit[oó]|abon[oó]))\b|\bingreso (de|por)\b/i;
const NO_ES_INGRESO =
  /\b(rechazad[ao]|declinad[ao]|fallid[ao]|fall[oó]|no se pudo|reversad[ao]|reverso|devoluci[oó]n|reembolso)\b|\bclave (din[aá]mica|temporal)|\bc[oó]digo\b|\bOTP\b|\b(abono|pago) (de|a) (tu |su )?(tarjeta|cr[eé]dito|obligaci[oó]n|cuota)|\bpago recibido/i;
const VERBO_DE_GASTO = /\b(compraste|pagaste|retiraste|transferiste|enviaste|realizaste|usaste)\b/i;

function origenDelIngreso(texto: string): string | null {
  // "Recibiste $100.000 de MARIA LOPEZ en tu cuenta..." -> "Maria Lopez"
  const m = texto.match(/\bde\s+(?!tu\b|su\b|la\b|el\b|los\b|las\b|ahorros\b|corriente\b|n[oó]mina\b|\$|\d)([\p{L}][^,;*•\n]*?)(?=\s+(?:en|a tu|a su|a la|con|por|el|desde|terminad|cuenta|cta|T\.|\d{1,2}[/\-]\d{1,2})\b|\s*[*•]|[,;]|\.(?:\s|$)|$)/iu);
  const v = m?.[1]?.trim();
  return v && v.length >= 2 ? nombrePropio(v).slice(0, 80) : null;
}

export function interpretarIngreso(titulo: string, texto: string): IngresoInterpretado | null {
  const todo = `${titulo ?? ''}. ${texto ?? ''}`.replace(/\s+/g, ' ').trim();
  if (!todo || NO_ES_INGRESO.test(todo) || VERBO_DE_GASTO.test(todo) || !ES_INGRESO.test(todo)) return null;
  const valor = monto(todo);
  if (valor == null) return null;
  return { monto: valor, moneda: moneda(todo), origen: origenDelIngreso(todo), ultimos4: ultimosCuatro(todo) };
}
