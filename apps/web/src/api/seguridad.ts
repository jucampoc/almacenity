import type {
  PerfilPropio,
  PerfilUsuario,
  RespuestaInicioSesion,
  ResultadoInicioSesion,
  SolicitudInicioSesion,
  SolicitudActualizarPerfil,
  SolicitudCambiarContrasena,
  SolicitudRegistroCliente,
  SolicitudAceptarInvitacion,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export function iniciarSesion(solicitud: SolicitudInicioSesion): Promise<ResultadoInicioSesion> {
  return solicitar<ResultadoInicioSesion>('/seguridad/iniciar-sesion', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function registrarCliente(
  solicitud: SolicitudRegistroCliente,
): Promise<RespuestaInicioSesion> {
  return solicitar<RespuestaInicioSesion>('/seguridad/registro', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function aceptarInvitacion(solicitud: SolicitudAceptarInvitacion): Promise<void> {
  return solicitar<void>('/seguridad/invitaciones/aceptar', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function obtenerPerfil(): Promise<PerfilUsuario> {
  return solicitar<PerfilUsuario>('/seguridad/perfil');
}

const RUTA_PERFIL = '/seguridad/perfil';

export const clavesSeguridad = {
  perfilPropio: ['seguridad', 'perfil'] as const,
};

export function obtenerPerfilPropio(): Promise<PerfilPropio> {
  return solicitar<PerfilPropio>(RUTA_PERFIL);
}

export function actualizarPerfilPropio(
  solicitud: SolicitudActualizarPerfil,
): Promise<PerfilPropio> {
  return solicitar<PerfilPropio>(RUTA_PERFIL, { metodo: 'PATCH', cuerpo: solicitud });
}

export function cambiarContrasenaPropia(solicitud: SolicitudCambiarContrasena): Promise<void> {
  return solicitar<void>(`${RUTA_PERFIL}/contrasena`, { metodo: 'PUT', cuerpo: solicitud });
}
