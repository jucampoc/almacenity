const CLAVE_INTENTO_GOOGLE = 'almacenity.google';

type DatosIntentoGoogle =
  | { proposito: 'entrada'; intento: string; codigoEmpresa: string; origen: string }
  | { proposito: 'vinculo'; intento: string };

export type IntentoGoogle = DatosIntentoGoogle & { regreso: string };

export function leerIntentoGoogle(): IntentoGoogle | null {
  const guardado = sessionStorage.getItem(CLAVE_INTENTO_GOOGLE);
  return guardado ? (JSON.parse(guardado) as IntentoGoogle) : null;
}

export function borrarIntentoGoogle(): void {
  sessionStorage.removeItem(CLAVE_INTENTO_GOOGLE);
}

export function irAGoogle(url: string, intento: DatosIntentoGoogle): void {
  const regreso = `${window.location.pathname}${window.location.search}`;
  sessionStorage.setItem(CLAVE_INTENTO_GOOGLE, JSON.stringify({ ...intento, regreso }));
  window.location.assign(url);
}
