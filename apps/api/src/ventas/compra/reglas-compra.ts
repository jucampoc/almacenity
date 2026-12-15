import { RUTA_COMPRA_CENTRAL, RUTA_RESULTADO_TIENDA } from '@almacenity/tipos';

export const VIGENCIA_TRASPASO_MS = 5 * 60_000;
export const VIGENCIA_CODIGO_RESULTADO_MS = 10 * 60_000;

export const MENSAJE_COMPRA_CENTRAL_NO_DISPONIBLE =
  'La compra en línea no está disponible en este momento. Tu carrito se conserva: inténtalo más tarde.';
export const MENSAJE_TRASPASO_NO_VALIDO =
  'El enlace de compra venció o ya se usó. Vuelve a la tienda y continúa tu compra de nuevo.';
export const MENSAJE_RESULTADO_NO_VALIDO =
  'Este enlace de resultado venció o ya se usó. Consulta tu pedido en «Mis pedidos».';
export const MENSAJE_PERFIL_INACTIVO =
  'Tu perfil de cliente en esta tienda está inactivo y no puede hacer pedidos nuevos. Puedes consultar tus pedidos anteriores.';
export const MENSAJE_CUENTA_CON_PERFIL =
  'Tu cuenta ya tiene un perfil en esta tienda y no puede reclamar otro. Tu perfil y tus pedidos siguen igual.';
export const MENSAJE_RECLAMO_REGISTRADO =
  'Recibimos tu solicitud. El caso queda pendiente de una revisión de seguridad; mientras tanto, tu cuenta y ese perfil siguen separados. Si creas un perfil propio antes de la respuesta, tu cuenta conserva ese y ya no podrá recibir el otro.';
export const MENSAJE_RECLAMO_CODIGO_SOLICITADO =
  'Si hay un perfil de esta tienda con ese correo de contacto, enviamos allí un código que vence en 10 minutos. Escríbelo para confirmar que el perfil es tuyo.';
export const MENSAJE_RECLAMO_CODIGO_NO_VALIDO =
  'El código no es válido o venció. Revísalo o pide uno nuevo.';
export const MENSAJE_PERFIL_VINCULADO = 'El perfil quedó vinculado a tu cuenta. Ya puedes usarlo.';
export const MENSAJE_SEPARACION_SOLICITADA =
  'Enviamos un código a tu correo de acceso. Vence en 10 minutos. Sin esa confirmación no cambia nada.';
export const MENSAJE_SEPARACION_CONFIRMADA =
  'Recibimos tu confirmación. El soporte revisará la solicitud; mientras tanto, el perfil sigue en tu cuenta.';
export const MENSAJE_SEPARACION_SIN_PERFIL = 'Tu cuenta no tiene un perfil en esta tienda.';
export const MENSAJE_SEPARACION_EN_REVISION =
  'Ya confirmaste esta solicitud. El soporte la está revisando.';
export const MENSAJE_SEPARACION_SIN_CORREO =
  'Necesitas un correo de acceso verificado para pedir esto.';
export const MENSAJE_SEPARACION_RETIRADA =
  'Retiraste la solicitud. Tu perfil sigue en tu cuenta y el soporte ya no la revisará.';
export const MENSAJE_SEPARACION_SIN_PENDIENTE =
  'No tienes una solicitud pendiente. Si el soporte ya la completó, no se puede deshacer: pide una corrección nueva al soporte.';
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
