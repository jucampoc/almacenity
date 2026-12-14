import { RUTA_COMPRA_CENTRAL, RUTA_RESULTADO_TIENDA } from '@almacenity/tipos';

export const VIGENCIA_TRASPASO_MS = 5 * 60_000;
export const VIGENCIA_CODIGO_RESULTADO_MS = 10 * 60_000;

export const MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE =
  'La compra en línea no está disponible en esta tienda.';
export const MENSAJE_TRASPASO_NO_VALIDO =
  'El enlace de compra venció o ya se usó. Vuelve a la tienda y continúa tu compra de nuevo.';
export const MENSAJE_RESULTADO_NO_VALIDO =
  'Este enlace de resultado venció o ya se usó. Consulta tu pedido en «Mis pedidos».';
export const MENSAJE_PERFIL_INACTIVO =
  'Tu perfil de cliente en esta tienda está inactivo y no puede hacer pedidos nuevos. Puedes consultar tus pedidos anteriores.';
export const MENSAJE_TELEFONO_EN_OTRO_PERFIL =
  'Ese teléfono no se puede usar en tu perfil. Déjalo vacío o, si ya tenías un perfil en esta tienda, pide reclamarlo.';
export const MENSAJE_RECLAMO_REGISTRADO =
  'Recibimos tu solicitud. La tienda revisará el caso antes de cualquier vinculación; mientras tanto, tu cuenta y ese perfil siguen separados.';
export const MENSAJE_PEDIDO_INEXISTENTE = 'El pedido no existe';

const PATRON_SUBDOMINIO = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export function urlDeTienda(
  origenCentral: string,
  dominio: string,
  subdominio: string | null,
): string | null {
  if (!dominio || !subdominio || !PATRON_SUBDOMINIO.test(subdominio)) {
    return null;
  }
  const central = new URL(origenCentral);
  const destino = new URL(central.origin);
  destino.hostname = `${subdominio}.${dominio}`;
  return destino.origin;
}

export function urlDeCompraCentral(origenCentral: string, codigoEmpresa: string, token: string) {
  const destino = new URL(RUTA_COMPRA_CENTRAL, origenCentral);
  destino.searchParams.set('empresa', codigoEmpresa);
  destino.hash = token;
  return destino.toString();
}

export function urlDeResultado(origenTienda: string, codigo: string): string {
  const destino = new URL(RUTA_RESULTADO_TIENDA, origenTienda);
  destino.hash = codigo;
  return destino.toString();
}
