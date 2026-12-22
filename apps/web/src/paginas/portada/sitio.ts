import { RUTA_INICIAR_SESION } from '../../sesion/almacenamiento';

export const RUTA_PORTADA = '/conoce-almacenity';

const HOSTS_INFORMATIVOS = ['almacenity.com', 'www.almacenity.com'];
const ORIGEN_ACCESO_CENTRAL = 'https://app.almacenity.com';

export function esSitioInformativo(host: string): boolean {
  return HOSTS_INFORMATIVOS.includes(host.toLowerCase());
}

export function enlaceDeAcceso(host: string): string {
  return esSitioInformativo(host)
    ? `${ORIGEN_ACCESO_CENTRAL}${RUTA_INICIAR_SESION}`
    : RUTA_INICIAR_SESION;
}
