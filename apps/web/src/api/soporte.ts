import type {
  CorreccionVinculo,
  DetalleCasoReclamo,
  EstadoCasoReclamo,
  EstadoCorreccionVinculo,
  EstadoMfaOperador,
  EstadoSesionOperador,
  PaginaCasosReclamo,
  PaginaCorreccionesVinculo,
  PaginaRechazosTelefono,
  RegistroTotpCuenta,
  ResultadoCasoReclamo,
  ResultadoCorreccionVinculo,
  SolicitudAprobacionCorreccion,
  SolicitudAprobacionReclamo,
  SolicitudCorreccionVinculo,
  SolicitudRevisionReclamo,
} from '@almacenity/tipos';
import type {
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { solicitar } from './cliente';

export const clavesSoporte = {
  todo: ['plataforma'] as const,
  sesion: ['plataforma', 'sesion'] as const,
  mfa: ['plataforma', 'mfa'] as const,
  casos: function (estado: EstadoCasoReclamo | '', pagina: number) {
    return ['plataforma', 'reclamos', { estado, pagina }] as const;
  },
  caso: function (id: number) {
    return ['plataforma', 'reclamos', id] as const;
  },
  correcciones: function (filtro: FiltroCorrecciones) {
    return ['plataforma', 'correcciones', filtro] as const;
  },
  correccion: function (id: number) {
    return ['plataforma', 'correcciones', id] as const;
  },
  rechazos: function (empresaId: number, pagina: number) {
    return ['plataforma', 'rechazos', { empresaId, pagina }] as const;
  },
};

export interface FiltroCorrecciones {
  estado: EstadoCorreccionVinculo | '';
  reclamoId: number | null;
  pagina: number;
}

interface RespuestaFactor {
  mfaCompletado: true;
  codigosRecuperacion?: string[] | null;
}

function consultar<T>(ruta: string): Promise<T> {
  return solicitar<T>(`/plataforma/${ruta}`, { sinSesion: true });
}

function enviar<T>(ruta: string, cuerpo: unknown = {}): Promise<T> {
  return solicitar<T>(`/plataforma/${ruta}`, { metodo: 'POST', cuerpo, sinSesion: true });
}

export function obtenerSesionOperador(): Promise<EstadoSesionOperador> {
  return consultar('sesion');
}

export function iniciarSesionOperador(correo: string, contrasena: string): Promise<unknown> {
  return enviar('sesion/iniciar', { correo, contrasena });
}

export function cerrarSesionOperador(): Promise<void> {
  return enviar('sesion/cerrar');
}

export function obtenerMfaOperador(): Promise<EstadoMfaOperador> {
  return consultar('mfa');
}

export function nuevoTotpOperador(): Promise<RegistroTotpCuenta> {
  return enviar('mfa/totp');
}

export function confirmarTotpOperador(codigo: string): Promise<RespuestaFactor> {
  return enviar('mfa/totp/confirmar', { codigo });
}

export function verificarTotpOperador(codigo: string): Promise<RespuestaFactor> {
  return enviar('mfa/totp/verificar', { codigo });
}

export function usarCodigoOperador(codigo: string): Promise<RespuestaFactor> {
  return enviar('mfa/recuperacion', { codigo });
}

export function opcionesRegistroOperador(): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return enviar('mfa/passkeys/opciones-registro');
}

export function registrarPasskeyOperador(respuesta: unknown): Promise<RespuestaFactor> {
  return enviar('mfa/passkeys/registro', { respuesta });
}

export function opcionesPasskeyOperador(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return enviar('mfa/passkeys/opciones-verificacion');
}

export function verificarPasskeyOperador(respuesta: unknown): Promise<RespuestaFactor> {
  return enviar('mfa/passkeys/verificacion', { respuesta });
}

export function reautenticarTotpOperador(codigo: string): Promise<void> {
  return enviar('mfa/reautenticacion/totp', { codigo });
}

export function opcionesReautenticacionOperador(): Promise<PublicKeyCredentialRequestOptionsJSON> {
  return enviar('mfa/passkeys/opciones-reautenticacion');
}

export function reautenticarPasskeyOperador(respuesta: unknown): Promise<void> {
  return enviar('mfa/passkeys/reautenticacion', { respuesta });
}

export function listarCasos(
  estado: EstadoCasoReclamo | '',
  pagina: number,
): Promise<PaginaCasosReclamo> {
  const parametros = new URLSearchParams({ pagina: String(pagina) });
  if (estado) {
    parametros.set('estado', estado);
  }
  return consultar(`reclamos?${parametros.toString()}`);
}

export function obtenerCaso(id: number): Promise<DetalleCasoReclamo> {
  return consultar(`reclamos/${id}`);
}

export function revisarCaso(
  id: number,
  solicitud: SolicitudRevisionReclamo,
): Promise<ResultadoCasoReclamo> {
  return enviar(`reclamos/${id}/revision`, solicitud);
}

export function aprobarCaso(
  id: number,
  solicitud: SolicitudAprobacionReclamo,
): Promise<ResultadoCasoReclamo> {
  return enviar(`reclamos/${id}/aprobacion`, solicitud);
}

export function listarCorrecciones(filtro: FiltroCorrecciones): Promise<PaginaCorreccionesVinculo> {
  const parametros = new URLSearchParams({ pagina: String(filtro.pagina) });
  if (filtro.estado) {
    parametros.set('estado', filtro.estado);
  }
  if (filtro.reclamoId !== null) {
    parametros.set('reclamoId', String(filtro.reclamoId));
  }
  return consultar(`correcciones-vinculo?${parametros.toString()}`);
}

export function obtenerCorreccion(id: number): Promise<CorreccionVinculo> {
  return consultar(`correcciones-vinculo/${id}`);
}

export function proponerCorreccion(
  solicitud: SolicitudCorreccionVinculo,
): Promise<ResultadoCorreccionVinculo> {
  return enviar('correcciones-vinculo', solicitud);
}

export function aprobarCorreccion(
  id: number,
  solicitud: SolicitudAprobacionCorreccion,
): Promise<ResultadoCorreccionVinculo> {
  return enviar(`correcciones-vinculo/${id}/aprobacion`, solicitud);
}

export function listarRechazos(empresaId: number, pagina: number): Promise<PaginaRechazosTelefono> {
  return consultar(`rechazos-telefono?empresaId=${empresaId}&pagina=${pagina}`);
}
