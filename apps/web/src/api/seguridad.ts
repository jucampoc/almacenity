import type {
  RespuestaInicioSesion,
  SolicitudInicioSesion,
  UsuarioSesion,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

export function iniciarSesion(solicitud: SolicitudInicioSesion): Promise<RespuestaInicioSesion> {
  return solicitar<RespuestaInicioSesion>('/seguridad/iniciar-sesion', {
    metodo: 'POST',
    cuerpo: solicitud,
  });
}

export function obtenerPerfil(): Promise<UsuarioSesion> {
  return solicitar<UsuarioSesion>('/seguridad/perfil');
}
