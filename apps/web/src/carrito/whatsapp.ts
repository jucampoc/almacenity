import { formatearPesos } from '../utilidades/formato';
import { subtotalCentavos, type LineaCarrito } from './lineas';

export const RUTA_CATALOGO_PUBLICO = '/catalogo';

function pesos(valor: number): string {
  return formatearPesos(valor).replace(/\s/g, ' ');
}

function describirLinea(linea: LineaCarrito, posicion: number): string {
  const codigos = linea.codigoVariante ? `${linea.codigo} · ${linea.codigoVariante}` : linea.codigo;
  const nombre = linea.variante ? `${linea.nombre} (${linea.variante})` : linea.nombre;
  const subtotal = subtotalCentavos(linea) / 100;
  return [
    `${posicion}. ${codigos} · ${nombre}`,
    `   ${linea.cantidad} × ${pesos(linea.precio)} = ${pesos(subtotal)}`,
  ].join('\n');
}

export function construirMensajePedido(
  lineas: LineaCarrito[],
  total: number,
  nombre?: string,
): string {
  const nombreLimpio = nombre?.trim();
  const saludo = nombreLimpio
    ? `Hola, soy ${nombreLimpio} y quiero hacer este pedido:`
    : 'Hola, quiero hacer este pedido:';
  const disponibles = lineas.filter(function (linea) {
    return !linea.noDisponible;
  });
  const detalle = disponibles.map(function (linea, indice) {
    return describirLinea(linea, indice + 1);
  });
  return [
    saludo,
    '',
    ...detalle,
    '',
    `*Total: ${pesos(total)}*`,
    '',
    'Disponibilidad sujeta a confirmación.',
    `Catálogo: ${window.location.origin}${RUTA_CATALOGO_PUBLICO}`,
  ].join('\n');
}

export function enlaceWhatsApp(numero: string, mensaje: string): string {
  return `https://wa.me/${numero.replace(/\D/g, '')}?text=${encodeURIComponent(mensaje)}`;
}
