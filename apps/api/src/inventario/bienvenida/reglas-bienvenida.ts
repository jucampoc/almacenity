import {
  NOMBRES_RED_BIENVENIDA,
  type EnlaceBienvenida,
  type EnlacePublicoBienvenida,
  type RedBienvenida,
} from '@almacenity/tipos';
import { normalizarWhatsapp } from '../../comun/configuracion/configuracion.service';

const DOMINIOS_POR_RED: Partial<Record<RedBienvenida, string[]>> = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
};
const PATRON_ESQUEMA = /^[a-z][a-z0-9+.-]*:/i;

export function mensajeEnlaceInvalido(red: RedBienvenida): string {
  if (red === 'whatsapp') {
    return 'Escribe el WhatsApp con el indicativo del país, por ejemplo 57 300 123 4567.';
  }
  if (red === 'otro') {
    return 'El otro enlace necesita un nombre y una dirección que empiece por https://.';
  }
  return `El enlace de ${NOMBRES_RED_BIENVENIDA[red]} debe ser una dirección de ${DOMINIOS_POR_RED[red]?.[0]}.`;
}

function direccionSegura(valor: string): URL | null {
  const texto = PATRON_ESQUEMA.test(valor) ? valor : `https://${valor}`;
  if (!URL.canParse(texto)) {
    return null;
  }
  const direccion = new URL(texto);
  const propia = direccion.protocol === 'https:' && !direccion.username && !direccion.password;
  return propia && direccion.hostname.includes('.') ? direccion : null;
}

export function normalizarEnlace(enlace: EnlaceBienvenida): EnlaceBienvenida | null {
  const { red } = enlace;
  if (red === 'whatsapp') {
    const numero = normalizarWhatsapp(enlace.destino);
    return numero ? { red, destino: numero, titulo: null } : null;
  }
  const direccion = direccionSegura(enlace.destino.trim());
  if (!direccion) {
    return null;
  }
  if (red === 'otro') {
    const titulo = (enlace.titulo ?? '').trim();
    return titulo ? { red, destino: direccion.href, titulo } : null;
  }
  const admitida = DOMINIOS_POR_RED[red]?.some(function (dominio) {
    return direccion.hostname === dominio || direccion.hostname.endsWith(`.${dominio}`);
  });
  return admitida ? { red, destino: direccion.href, titulo: null } : null;
}

export function aEnlacePublico(enlace: EnlaceBienvenida): EnlacePublicoBienvenida {
  return {
    red: enlace.red,
    titulo: enlace.titulo ?? NOMBRES_RED_BIENVENIDA[enlace.red],
    url: enlace.red === 'whatsapp' ? `https://wa.me/${enlace.destino}` : enlace.destino,
  };
}
