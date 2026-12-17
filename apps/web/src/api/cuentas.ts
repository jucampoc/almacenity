import type {
  DatosActivacion,
  EstadoCorreosRecuperacion,
  RespuestaSolicitudEnviada,
  ResultadoActivacion,
  ResultadoRestablecimiento,
  SolicitudActivarCuenta,
  SolicitudCambioCorreo,
  SolicitudCompletarRestablecimiento,
  SolicitudCorreoRecuperacion,
  SolicitudEnlaceCuenta,
  SolicitudInvitarEmpleado,
  SolicitudInvitarUsuario,
  SolicitudRestablecimientoPropio,
  UsuarioResumen,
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

export function invitarEmpleado(
  solicitud: SolicitudInvitarEmpleado,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>('/seguridad/empleados/invitaciones', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function reenviarInvitacion(
  alcance: AlcanceCuentas,
  id: number,
  correo?: string,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(`/seguridad/${alcance}/${id}/invitacion`, {
    metodo: 'POST',
    cuerpo: correo ? { correo } : {},
  });
}

export function revocarInvitacion(alcance: AlcanceCuentas, id: number): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(`/seguridad/${alcance}/${id}/invitacion/revocar`, {
    metodo: 'POST',
  });
}

export function iniciarRestablecimiento(
  alcance: AlcanceCuentas,
  id: number,
): Promise<RespuestaSolicitudEnviada> {
  return solicitar<RespuestaSolicitudEnviada>(`/seguridad/${alcance}/${id}/restablecimiento`, {
    metodo: 'POST',
  });
}
