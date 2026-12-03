import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const BYTES_SECRETO_TOTP = 20;
export const PERIODO_TOTP_SEGUNDOS = 30;
export const DIGITOS_TOTP = 6;
export const VENTANA_TOTP = 1;
export const EMISOR_TOTP = 'Almacenity Plataforma';

const ALFABETO_BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const FORMATO_CODIGO = /^\d{6}$/;

export function codificarBase32(datos: Buffer): string {
  let bits = 0;
  let valor = 0;
  let salida = '';
  for (const byte of datos) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO_BASE32[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    salida += ALFABETO_BASE32[(valor << (5 - bits)) & 31];
  }
  return salida;
}

export function decodificarBase32(texto: string): Buffer {
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const caracter of texto.toUpperCase()) {
    const indice = ALFABETO_BASE32.indexOf(caracter);
    if (indice < 0) {
      throw new Error('Base32 inválido');
    }
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generarSecretoTotp(): string {
  return codificarBase32(randomBytes(BYTES_SECRETO_TOTP));
}

export function pasoDeTiempo(ahora: number): number {
  return Math.floor(ahora / 1000 / PERIODO_TOTP_SEGUNDOS);
}

export function codigoTotp(secreto: string, paso: number): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const resumen = createHmac('sha1', decodificarBase32(secreto)).update(contador).digest();
  const desplazamiento = resumen[resumen.length - 1] & 15;
  const numero = resumen.readUInt32BE(desplazamiento) & 0x7fffffff;
  return String(numero % 10 ** DIGITOS_TOTP).padStart(DIGITOS_TOTP, '0');
}

export function normalizarCodigoTotp(codigo: string): string {
  return codigo.replace(/\s+/g, '');
}

export function pasoDelCodigo(secreto: string, codigo: string, ahora: number): number | null {
  const normalizado = normalizarCodigoTotp(codigo);
  if (!FORMATO_CODIGO.test(normalizado)) {
    return null;
  }
  const actual = pasoDeTiempo(ahora);
  let encontrado: number | null = null;
  for (let diferencia = -VENTANA_TOTP; diferencia <= VENTANA_TOTP; diferencia += 1) {
    const paso = actual + diferencia;
    const esperado = Buffer.from(codigoTotp(secreto, paso));
    if (timingSafeEqual(esperado, Buffer.from(normalizado)) && encontrado === null) {
      encontrado = paso;
    }
  }
  return encontrado;
}

export function uriOtpauth(correo: string, secreto: string, emisor: string = EMISOR_TOTP): string {
  const etiqueta = encodeURIComponent(`${emisor}:${correo}`);
  const parametros = new URLSearchParams({
    secret: secreto,
    issuer: emisor,
    algorithm: 'SHA1',
    digits: String(DIGITOS_TOTP),
    period: String(PERIODO_TOTP_SEGUNDOS),
  });
  return `otpauth://totp/${etiqueta}?${parametros.toString()}`;
}
