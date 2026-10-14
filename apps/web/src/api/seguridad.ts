import type {
  PerfilUsuario,
  RespuestaInicioSesion,
  SolicitudInicioSesion,
  SolicitudRegistroCliente,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export function iniciarSesion(solicitud: SolicitudInicioSesion): Promise<RespuestaInicioSesion> {
  return solicitar<RespuestaInicioSesion>('/seguridad/iniciar-sesion', {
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

export function obtenerPerfil(): Promise<PerfilUsuario> {
  return solicitar<PerfilUsuario>('/seguridad/perfil');
}
