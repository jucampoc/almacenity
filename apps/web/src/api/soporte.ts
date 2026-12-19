import type {
  ColasCorreo,
  DetalleCasoReclamo,
  DetalleCorreccionVinculo,
  DetalleRecuperacion,
  DominiosDeEmpresa,
  EstadoCasoReclamo,
  EstadoCorreccionVinculo,
  EstadoMfaOperador,
  EstadoRecuperacion,
  EstadoSesionOperador,
  EstadoSolicitudSeparacion,
  MotivoRevisionAviso,
  OperacionCorreccionVinculo,
  PaginaAvisosEnRevision,
  PaginaCasosReclamo,
  PaginaCorreccionesVinculo,
  PaginaRechazosTelefono,
  PaginaEmpresasDominios,
  PaginaRecuperaciones,
  PaginaSolicitudesSeparacion,
  RegistroTotpCuenta,
  ResultadoCasoReclamo,
  ResultadoCierreRegistrado,
  ResultadoCorreccionVinculo,
  ResultadoDecisionRecuperacion,
  ResultadoDominioEmpresa,
  ResultadoReanudacionCola,
  ResultadoReenvioAviso,
  SolicitudAprobacionCorreccion,
  SolicitudAprobacionReclamo,
  SolicitudAprobacionRecuperacion,
  SolicitudCierreAviso,
  SolicitudReenvioAviso,
  SolicitudRevincularPerfil,
  SolicitudRevisionReclamo,
  SolicitudRevisionRecuperacion,
  SolicitudSeparacionSoporte,
  SolicitudSepararVinculo,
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
  recuperaciones: function (estado: EstadoRecuperacion | '', pagina: number) {
    return ['plataforma', 'recuperaciones', { estado, pagina }] as const;
  },
  dominios: ['plataforma', 'dominios'] as const,
  empresasDominios: function (nombre: string, pagina: number) {
    return ['plataforma', 'dominios', { nombre, pagina }] as const;
  },
  dominiosEmpresa: function (empresaId: number) {
    return ['plataforma', 'dominios', empresaId] as const;
  },
  recuperacion: function (id: number) {
    return ['plataforma', 'recuperaciones', id] as const;
  },
  correcciones: function (filtro: FiltroCorrecciones) {
    return ['plataforma', 'correcciones', filtro] as const;
  },
  correccion: function (id: number) {
    return ['plataforma', 'correcciones', id] as const;
  },
  solicitudes: function (estado: EstadoSolicitudSeparacion | '', pagina: number) {
    return ['plataforma', 'solicitudes', { estado, pagina }] as const;
  },
  solicitud: function (id: number) {
    return ['plataforma', 'solicitudes', id] as const;
  },
  avisosEnRevision: function (motivo: MotivoRevisionAviso | '', pagina: number) {
    return ['plataforma', 'avisos-en-revision', { motivo, pagina }] as const;
  },
  colasCorreo: ['plataforma', 'cola-correo'] as const,
  rechazos: function (empresaId: number, pagina: number) {
    return ['plataforma', 'rechazos', { empresaId, pagina }] as const;
  },
};

export interface FiltroCorrecciones {
  estado?: EstadoCorreccionVinculo | '';
  operacion?: OperacionCorreccionVinculo | '';
  reclamoId?: number;
  solicitudId?: number;
  pagina?: number;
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

export function listarRecuperaciones(
  estado: EstadoRecuperacion | '',
  pagina: number,
): Promise<PaginaRecuperaciones> {
  const parametros = new URLSearchParams({ pagina: String(pagina) });
  if (estado) {
    parametros.set('estado', estado);
  }
  return consultar(`recuperaciones?${parametros.toString()}`);
}

export function obtenerRecuperacion(id: number): Promise<DetalleRecuperacion> {
  return consultar(`recuperaciones/${id}`);
}

export function revisarRecuperacion(
  id: number,
  solicitud: SolicitudRevisionRecuperacion,
): Promise<ResultadoDecisionRecuperacion> {
  return enviar(`recuperaciones/${id}/revision`, solicitud);
}

export function aprobarRecuperacion(
  id: number,
  solicitud: SolicitudAprobacionRecuperacion,
): Promise<ResultadoDecisionRecuperacion> {
  return enviar(`recuperaciones/${id}/aprobacion`, solicitud);
}

export function listarEmpresasDominios(
  nombre: string,
  pagina: number,
): Promise<PaginaEmpresasDominios> {
  const parametros = new URLSearchParams({ pagina: String(pagina) });
  if (nombre) {
    parametros.set('nombre', nombre);
  }
  return consultar(`dominios/empresas?${parametros.toString()}`);
}

export function obtenerDominiosEmpresa(empresaId: number): Promise<DominiosDeEmpresa> {
  return consultar(`dominios/empresas/${empresaId}`);
}

export function iniciarDominio(
  empresaId: number,
  dominio: string,
): Promise<ResultadoDominioEmpresa> {
  return enviar(`dominios/empresas/${empresaId}`, { dominio });
}

export function verificarDominio(id: number): Promise<ResultadoDominioEmpresa> {
  return enviar(`dominios/${id}/verificacion`);
}

export function retirarDominio(id: number, motivo: string): Promise<ResultadoDominioEmpresa> {
  return enviar(`dominios/${id}/retiro`, { motivo });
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
  const parametros = new URLSearchParams({ pagina: String(filtro.pagina ?? 1) });
  for (const clave of ['estado', 'operacion', 'reclamoId', 'solicitudId'] as const) {
    const valor = filtro[clave];
    if (valor) {
      parametros.set(clave, String(valor));
    }
  }
  return consultar(`correcciones-vinculo?${parametros.toString()}`);
}

export function obtenerCorreccion(id: number): Promise<DetalleCorreccionVinculo> {
  return consultar(`correcciones-vinculo/${id}`);
}

export function listarSolicitudesSeparacion(
  estado: EstadoSolicitudSeparacion | '',
  pagina: number,
): Promise<PaginaSolicitudesSeparacion> {
  const parametros = new URLSearchParams({ pagina: String(pagina) });
  if (estado) {
    parametros.set('estado', estado);
  }
  return consultar(`correcciones-vinculo/solicitudes?${parametros.toString()}`);
}

export function obtenerSolicitudSeparacion(id: number): Promise<SolicitudSeparacionSoporte> {
  return consultar(`correcciones-vinculo/solicitudes/${id}`);
}

export function separarVinculo(
  solicitud: SolicitudSepararVinculo,
): Promise<ResultadoCorreccionVinculo> {
  return enviar('correcciones-vinculo/separaciones', solicitud);
}

export function revincularPerfil(
  solicitud: SolicitudRevincularPerfil,
): Promise<ResultadoCorreccionVinculo> {
  return enviar('correcciones-vinculo/revinculaciones', solicitud);
}

export function aprobarCorreccion(
  id: number,
  solicitud: SolicitudAprobacionCorreccion,
): Promise<ResultadoCorreccionVinculo> {
  return enviar(`correcciones-vinculo/${id}/aprobacion`, solicitud);
}

export function listarAvisosEnRevision(
  motivo: MotivoRevisionAviso | '',
  pagina: number,
): Promise<PaginaAvisosEnRevision> {
  const parametros = new URLSearchParams({ pagina: String(pagina) });
  if (motivo) {
    parametros.set('motivo', motivo);
  }
  return consultar(`avisos-vinculo/en-revision?${parametros.toString()}`);
}

export function reenviarAviso(
  id: number,
  solicitud: SolicitudReenvioAviso,
): Promise<ResultadoReenvioAviso> {
  return enviar(`avisos-vinculo/${id}/reenvio`, solicitud);
}

export function cerrarAviso(
  id: number,
  solicitud: SolicitudCierreAviso,
): Promise<ResultadoCierreRegistrado> {
  return enviar(`avisos-vinculo/${id}/cierre`, solicitud);
}

export function listarColasCorreo(): Promise<ColasCorreo> {
  return consultar('cola-correo');
}

export function reanudarCola(id: string, motivo: string): Promise<ResultadoReanudacionCola> {
  return enviar(`cola-correo/${id}/reanudacion`, { motivo });
}

export function listarRechazos(empresaId: number, pagina: number): Promise<PaginaRechazosTelefono> {
  return consultar(`rechazos-telefono?empresaId=${empresaId}&pagina=${pagina}`);
}
