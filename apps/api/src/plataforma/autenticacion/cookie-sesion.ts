import type { OrigenPlataforma } from './origen-plataforma';

export const NOMBRE_COOKIE_SEGURA = '__Host-almacenity_plataforma';
export const NOMBRE_COOKIE_LOCAL = 'almacenity_plataforma';

export function nombreCookieSesion(origen: OrigenPlataforma): string {
  return origen.seguro ? NOMBRE_COOKIE_SEGURA : NOMBRE_COOKIE_LOCAL;
}

export function leerCookie(cabecera: string | undefined, nombre: string): string | null {
  let encontrada: string | null = null;
  let repetida = false;
  for (const parte of (cabecera ?? '').split(';')) {
    const separador = parte.indexOf('=');
    if (separador < 0 || parte.slice(0, separador).trim() !== nombre) {
      continue;
    }
    repetida = encontrada !== null;
    encontrada = parte.slice(separador + 1).trim();
  }
  return repetida ? null : encontrada;
}

function atributos(origen: OrigenPlataforma, maximoSegundos: number): string {
  const partes = ['Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maximoSegundos}`];
  if (origen.seguro) {
    partes.push('Secure');
  }
  return partes.join('; ');
}

export function cookieDeSesion(
  origen: OrigenPlataforma,
  identificador: string,
  venceEn: Date,
  ahora: Date = new Date(),
): string {
  const segundos = Math.max(0, Math.floor((venceEn.getTime() - ahora.getTime()) / 1000));
  return `${nombreCookieSesion(origen)}=${identificador}; ${atributos(origen, segundos)}`;
}

export function cookieDeCierre(origen: OrigenPlataforma): string {
  return `${nombreCookieSesion(origen)}=; ${atributos(origen, 0)}`;
}
