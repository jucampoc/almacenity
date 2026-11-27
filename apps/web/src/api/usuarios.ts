import type {
  FiltroUsuarios,
  SolicitudActualizarUsuario,
  SolicitudCrearUsuario,
  SolicitudRestablecerContrasena,
  UsuarioResumen,
} from '@almacenity/tipos';
import { solicitar } from './cliente';

const RUTA_USUARIOS = '/seguridad/usuarios';

export const clavesUsuarios = {
  todas: ['usuarios'] as const,
  lista: function (filtro: FiltroUsuarios) {
    return ['usuarios', 'lista', filtro] as const;
  },
  detalle: function (id: number) {
    return ['usuarios', 'detalle', id] as const;
  },
};

function construirConsulta(filtro: FiltroUsuarios): string {
  const parametros = new URLSearchParams();
  if (filtro.busqueda) {
    parametros.set('busqueda', filtro.busqueda);
  }
  if (filtro.rolId) {
    parametros.set('rolId', String(filtro.rolId));
  }
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export function listarUsuarios(filtro: FiltroUsuarios): Promise<UsuarioResumen[]> {
  return solicitar<UsuarioResumen[]>(`${RUTA_USUARIOS}${construirConsulta(filtro)}`);
}

export function obtenerUsuario(id: number): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(`${RUTA_USUARIOS}/${id}`);
}

export function crearUsuario(solicitud: SolicitudCrearUsuario): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(RUTA_USUARIOS, { metodo: 'POST', cuerpo: solicitud });
}

export function actualizarUsuario(
  id: number,
  solicitud: SolicitudActualizarUsuario,
): Promise<UsuarioResumen> {
  return solicitar<UsuarioResumen>(`${RUTA_USUARIOS}/${id}`, {
    metodo: 'PATCH',
    cuerpo: solicitud,
  });
}

export function restablecerContrasena(
  id: number,
  solicitud: SolicitudRestablecerContrasena,
): Promise<void> {
  return solicitar<void>(`${RUTA_USUARIOS}/${id}/contrasena`, {
    metodo: 'PUT',
    cuerpo: solicitud,
  });
}
