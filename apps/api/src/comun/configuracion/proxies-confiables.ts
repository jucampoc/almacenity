import { isIP } from 'node:net';
import type { ConfigService } from '@nestjs/config';

export const VARIABLE_PROXIES = 'CONFIAR_PROXY';
const RANGOS_CON_NOMBRE = ['loopback', 'linklocal', 'uniquelocal'];
export const MENSAJE_PROXIES_NO_VALIDOS = `${VARIABLE_PROXIES} debe ser 0, un número de saltos o una lista separada por comas de direcciones, rangos CIDR o ${RANGOS_CON_NOMBRE.join(', ')}. No admite un rango que abarque todas las direcciones.`;
export const MENSAJE_PROXIES_EN_PRODUCCION = `En producción ${VARIABLE_PROXIES} debe ser 0, si no hay proxy, o la lista de direcciones de los proxies. Un número de saltos confía en quien se conecte, sea o no el proxy.`;

function esRango(texto: string): boolean {
  if (RANGOS_CON_NOMBRE.includes(texto)) {
    return true;
  }
  const [direccion, prefijo, ...resto] = texto.split('/');
  const version = isIP(direccion);
  if (version === 0 || resto.length > 0) {
    return false;
  }
  if (prefijo === undefined) {
    return true;
  }
  const bits = /^\d{1,3}$/.test(prefijo) ? Number(prefijo) : 0;
  return bits >= 1 && bits <= (version === 4 ? 32 : 128);
}

export function leerProxiesConfiables(configuracion: ConfigService): number | string[] {
  const texto = (configuracion.get<string>(VARIABLE_PROXIES) ?? '').trim();
  const produccion = configuracion.get<string>('NODE_ENV') === 'production';
  if (texto === '0' || (texto === '' && !produccion)) {
    return 0;
  }
  if (texto === '' || /^\d+$/.test(texto)) {
    if (produccion) {
      throw new Error(MENSAJE_PROXIES_EN_PRODUCCION);
    }
    return Number(texto);
  }
  const rangos = texto.split(',').map(function (rango) {
    return rango.trim().toLowerCase();
  });
  if (!rangos.every(esRango)) {
    throw new Error(MENSAJE_PROXIES_NO_VALIDOS);
  }
  return rangos;
}
