import type {
  ConsumoAlmacenamientoEmpresa,
  EmpresaCreadaPlataforma,
  EmpresaPlataforma,
  EstadoCorreoCobros,
  EstadoOperativoEmpresa,
  FiltroSuscripcion,
  PeriodoPorCobrar,
  PlanPlataforma,
  PruebaCorreoCobros,
  RespuestaSolicitudEnviada,
  ResultadoAnulacionCobro,
  ResultadoAnulacionSaldo,
  ResultadoAnulacionTerminacion,
  ResultadoCobroSuscripcion,
  ResultadoReemplazoSuscripcion,
  ResultadoCodigoEmpresa,
  ResultadoEstadoEmpresa,
  ResultadoLiquidacionSaldo,
  ResultadoSaldoSuscripcion,
  ResultadoSubdominioEmpresa,
  ResultadoSuscripcionEmpresa,
  ResultadoTerminacionSuscripcion,
  SolicitudAnularCobro,
  SolicitudAnularSaldo,
  SolicitudCrearEmpresa,
  SolicitudEstadoEmpresa,
  SolicitudInvitacionAdministrador,
  SolicitudLiquidarSaldo,
  SolicitudReemplazarSuscripcion,
  SolicitudRegistrarCobro,
  SolicitudRegistrarSaldo,
  SolicitudRegistrarSuscripcion,
  SolicitudTerminarSuscripcion,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA = '/plataforma/empresas';
const RUTA_CORREO = '/plataforma/correo-cobros';

export const clavesEmpresas = {
  todas: ['plataforma', 'empresas'] as const,
  planes: ['plataforma', 'planes'] as const,
  correo: ['plataforma', 'correo-cobros'] as const,
  almacenamiento: ['plataforma', 'almacenamiento'] as const,
  lista: function (
    nombre: string,
    estado: EstadoOperativoEmpresa | '',
    suscripcion: FiltroSuscripcion | '',
  ) {
    return ['plataforma', 'empresas', { nombre, estado, suscripcion }] as const;
  },
  empresa: function (id: number) {
    return ['plataforma', 'empresas', id] as const;
  },
  suscripciones: function (id: number) {
    return ['plataforma', 'empresas', id, 'suscripciones'] as const;
  },
  periodo: function (id: number, suscripcionId: number, fechaPago: string) {
    return ['plataforma', 'empresas', id, 'periodo', suscripcionId, fechaPago] as const;
  },
};

function enviar<T>(metodo: 'POST' | 'PATCH', ruta: string, cuerpo: unknown): Promise<T> {
  return solicitar<T>(`${RUTA}${ruta}`, { metodo, cuerpo, sinSesion: true });
}

export function listarEmpresas(
  nombre: string,
  estado: EstadoOperativoEmpresa | '',
  suscripcion: FiltroSuscripcion | '',
): Promise<EmpresaPlataforma[]> {
  const parametros = new URLSearchParams();
  if (nombre) {
    parametros.set('nombre', nombre);
  }
  if (estado) {
    parametros.set('estado', estado);
  }
  if (suscripcion) {
    parametros.set('suscripcion', suscripcion);
  }
  const consulta = parametros.toString();
  return solicitar(consulta ? `${RUTA}?${consulta}` : RUTA, { sinSesion: true });
}

export function obtenerEmpresa(id: number): Promise<EmpresaPlataforma> {
  return solicitar(`${RUTA}/${id}`, { sinSesion: true });
}

export function listarConsumoAlmacenamiento(): Promise<ConsumoAlmacenamientoEmpresa[]> {
  return solicitar('/plataforma/almacenamiento', { sinSesion: true });
}

export function listarPlanes(): Promise<PlanPlataforma[]> {
  return solicitar('/plataforma/planes', { sinSesion: true });
}

export function listarSuscripciones(id: number): Promise<SuscripcionHistorial[]> {
  return solicitar(`${RUTA}/${id}/suscripciones`, { sinSesion: true });
}

export function registrarSuscripcion(
  id: number,
  solicitud: SolicitudRegistrarSuscripcion,
): Promise<ResultadoSuscripcionEmpresa> {
  return enviar('POST', `/${id}/suscripcion`, solicitud);
}

export function reemplazarSuscripcion(
  id: number,
  solicitud: SolicitudReemplazarSuscripcion,
): Promise<ResultadoReemplazoSuscripcion> {
  return enviar('POST', `/${id}/suscripcion/reemplazo`, solicitud);
}

export function terminarSuscripcion(
  id: number,
  solicitud: SolicitudTerminarSuscripcion,
): Promise<ResultadoTerminacionSuscripcion> {
  return enviar('POST', `/${id}/suscripcion/terminacion`, solicitud);
}

export function anularTerminacion(
  id: number,
  solicitud: SolicitudTerminarSuscripcion,
): Promise<ResultadoAnulacionTerminacion> {
  return enviar('POST', `/${id}/suscripcion/terminacion/anulacion`, solicitud);
}

export function registrarSaldo(
  id: number,
  suscripcionId: number,
  solicitud: SolicitudRegistrarSaldo,
): Promise<ResultadoSaldoSuscripcion> {
  return enviar('POST', `/${id}/suscripciones/${suscripcionId}/saldos`, solicitud);
}

export function anularSaldo(
  id: number,
  saldoId: number,
  solicitud: SolicitudAnularSaldo,
): Promise<ResultadoAnulacionSaldo> {
  return enviar('POST', `/${id}/saldos/${saldoId}/anulacion`, solicitud);
}

export function liquidarSaldo(
  id: number,
  saldoId: number,
  solicitud: SolicitudLiquidarSaldo,
): Promise<ResultadoLiquidacionSaldo> {
  return enviar('POST', `/${id}/saldos/${saldoId}/liquidacion`, solicitud);
}

export function obtenerCorreoCobros(): Promise<EstadoCorreoCobros> {
  return solicitar(RUTA_CORREO, { sinSesion: true });
}

export function pedirPruebaCorreo(): Promise<PruebaCorreoCobros> {
  return solicitar(`${RUTA_CORREO}/prueba`, { metodo: 'POST', sinSesion: true });
}

export function confirmarPruebaCorreo(codigo: string): Promise<EstadoCorreoCobros> {
  return solicitar(`${RUTA_CORREO}/prueba/confirmacion`, {
    metodo: 'POST',
    cuerpo: { codigo },
    sinSesion: true,
  });
}

export function obtenerPeriodoPorCobrar(id: number, fechaPago: string): Promise<PeriodoPorCobrar> {
  return solicitar(`${RUTA}/${id}/cobros/periodo?fechaPago=${encodeURIComponent(fechaPago)}`, {
    sinSesion: true,
  });
}

export function registrarCobro(
  id: number,
  solicitud: SolicitudRegistrarCobro,
): Promise<ResultadoCobroSuscripcion> {
  return enviar('POST', `/${id}/cobros`, solicitud);
}

export function anularCobro(
  id: number,
  cobroId: number,
  solicitud: SolicitudAnularCobro,
): Promise<ResultadoAnulacionCobro> {
  return enviar('POST', `/${id}/cobros/${cobroId}/anulacion`, solicitud);
}

export function crearEmpresa(solicitud: SolicitudCrearEmpresa): Promise<EmpresaCreadaPlataforma> {
  return enviar('POST', '', solicitud);
}

export function suspenderEmpresa(
  id: number,
  solicitud: SolicitudEstadoEmpresa,
): Promise<ResultadoEstadoEmpresa> {
  return enviar('POST', `/${id}/suspender`, solicitud);
}

export function reactivarEmpresa(
  id: number,
  solicitud: SolicitudEstadoEmpresa,
): Promise<ResultadoEstadoEmpresa> {
  return enviar('POST', `/${id}/reactivar`, solicitud);
}

export function convertirSuspensionManual(
  id: number,
  solicitud: SolicitudEstadoEmpresa,
): Promise<ResultadoEstadoEmpresa> {
  return enviar('POST', `/${id}/suspension-manual`, solicitud);
}

export function cambiarSubdominioEmpresa(
  id: number,
  subdominio: string,
): Promise<ResultadoSubdominioEmpresa> {
  return enviar('PATCH', `/${id}/subdominio`, { subdominio });
}

export function asignarCodigoEmpresa(id: number, codigo: string): Promise<ResultadoCodigoEmpresa> {
  return enviar('PATCH', `/${id}/codigo`, { codigo });
}

export function invitarPrimerAdministrador(
  id: number,
  solicitud: SolicitudInvitacionAdministrador,
): Promise<RespuestaSolicitudEnviada> {
  return enviar('POST', `/${id}/invitaciones`, solicitud);
}
