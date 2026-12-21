import type {
  DatosActivacion,
  EstadoCorreosRecuperacion,
  PaginaSolicitudesInvitacion,
  RespuestaSolicitudEnviada,
  ResultadoActivacion,
  ResultadoRecuperacionCuenta,
  ResultadoRestablecimiento,
  SolicitudActivarCuenta,
  SolicitudCambioCorreo,
  SolicitudCompletarRestablecimiento,
  SolicitudConfirmarRecuperacion,
  SolicitudCorreoRecuperacion,
  SolicitudCorregirInvitacion,
  SolicitudEnlaceCuenta,
  SolicitudInvitarEmpleado,
  SolicitudInvitarUsuario,
  SolicitudCrearUsuarioConCredenciales,
  SolicitudRecuperacionCuenta,
  SolicitudRestablecimientoPropio,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export type AlcanceCuentas = 'usuarios' | 'empleados';

export function consultarActivacion(solicitud: SolicitudEnlaceCuenta): Promise<DatosActivacion> {
  return solicitar<DatosActivacion>('/seguridad/activacion/consultar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function activarCuenta(solicitud: SolicitudActivarCuenta): Promise<ResultadoActivacion> {
  return solicitar<ResultadoActivacion>('/seguridad/activacion', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function solicitarRestablecimiento(
  solicitud: SolicitudRestablecimientoPropio,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/restablecimiento', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function completarRestablecimiento(
  solicitud: SolicitudCompletarRestablecimiento,
): Promise<ResultadoRestablecimiento> {
  return solicitar<ResultadoRestablecimiento>('/seguridad/restablecimiento/completar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function solicitarRecuperacion(
  solicitud: SolicitudRecuperacionCuenta,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/recuperacion-cuenta', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function confirmarRecuperacion(
  solicitud: SolicitudConfirmarRecuperacion,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/recuperacion-cuenta/confirmar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function completarRecuperacion(
  solicitud: SolicitudCompletarRestablecimiento,
): Promise<ResultadoRecuperacionCuenta> {
  return solicitar<ResultadoRecuperacionCuenta>('/seguridad/recuperacion-cuenta/completar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function solicitarCambioCorreo(
  solicitud: SolicitudCambioCorreo,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/perfil/correo', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function confirmarCambioCorreo(
  solicitud: SolicitudEnlaceCuenta,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/correo-acceso/confirmar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export const clavesCorreosRecuperacion = {
  estado: ['seguridad', 'correos-recuperacion'] as const,
};

export function obtenerCorreosRecuperacion(): Promise<EstadoCorreosRecuperacion> {
  return solicitar<EstadoCorreosRecuperacion>('/seguridad/correos-recuperacion');
}

export function solicitarCorreoRecuperacion(
  solicitud: SolicitudCorreoRecuperacion,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/correos-recuperacion', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function confirmarCorreoRecuperacion(codigo: string): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/correos-recuperacion/confirmar', {
    metodo: 'POST',
    cuerpo: { codigo },
  });
}

export function invitarUsuario(
  solicitud: SolicitudInvitarUsuario,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/usuarios/invitaciones', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function crearUsuarioConCredenciales(
  solicitud: SolicitudCrearUsuarioConCredenciales,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/usuarios/credenciales', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function invitarEmpleado(
  solicitud: SolicitudInvitarEmpleado,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/empleados/invitaciones', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export type AlcanceSolicitudes = 'empresa' | 'tienda';

export const clavesSolicitudesInvitacion = {
  todas: ['seguridad', 'solicitudes-invitacion'] as const,
  pagina: function (alcance: AlcanceSolicitudes, pagina: number) {
    return ['seguridad', 'solicitudes-invitacion', alcance, pagina] as const;
  },
};

export function listarSolicitudesInvitacion(
  alcance: AlcanceSolicitudes,
  pagina: number,
): Promise<PaginaSolicitudesInvitacion> {
  return solicitar<PaginaSolicitudesInvitacion>(
    `/seguridad/solicitudes-invitacion/${alcance}?pagina=${pagina}`,
  );
}

export function reintentarSolicitudInvitacion(
  alcance: AlcanceSolicitudes,
  id: string,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(
    `/seguridad/solicitudes-invitacion/${alcance}/${encodeURIComponent(id)}/reintento`,
    { metodo: 'POST' },
  );
}

export function anularSolicitudInvitacion(
  alcance: AlcanceSolicitudes,
  id: string,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(
    `/seguridad/solicitudes-invitacion/${alcance}/${encodeURIComponent(id)}/anulacion`,
    { metodo: 'POST' },
  );
}

export function corregirSolicitudInvitacion(
  alcance: AlcanceSolicitudes,
  id: string,
  solicitud: SolicitudCorregirInvitacion,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(
    `/seguridad/solicitudes-invitacion/${alcance}/${encodeURIComponent(id)}/correccion`,
    { metodo: 'POST', cuerpo: solicitud },
  );
}

export function iniciarRestablecimiento(
  alcance: AlcanceCuentas,
  id: number,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(`/seguridad/${alcance}/${id}/restablecimiento`, {
    metodo: 'POST',
  });
}
