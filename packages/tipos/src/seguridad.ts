export const ROLES = [
  'desarrollador',
  'dueno',
  'encargada',
  'empacador',
  'distribuidor',
  'cliente',
] as const;

export const MENSAJE_TELEFONO_CON_CUENTA = 'Este teléfono ya tiene una cuenta. Inicia sesión.';

export type Rol = (typeof ROLES)[number];

export const CLASES_USUARIO = ['desarrollador', 'dueno', 'empleado', 'cliente'] as const;

export type ClaseUsuario = (typeof CLASES_USUARIO)[number];

export interface RolAsignado {
  id: number;
  nombre: string;
  clase: ClaseUsuario;
}

export interface SolicitudInicioSesion {
  telefono: string;
  contrasena: string;
}

export interface UsuarioSesion {
  id: number;
  nombre: string;
  rol: Rol;
}

export interface PerfilUsuario extends UsuarioSesion {
  permisos: string[];
  clase?: ClaseUsuario;
}

export interface PerfilPropio extends PerfilUsuario {
  telefono: string;
  correo: string | null;
  clase: ClaseUsuario;
  rolAsignado: RolAsignado | null;
}

export interface SolicitudActualizarPerfil {
  telefono?: string;
  correo?: string | null;
}

export interface SolicitudCambiarContrasena {
  contrasenaActual: string;
  contrasenaNueva: string;
}

export interface CargaToken {
  sub: number;
  nombre: string;
  rol: Rol;
  empresaId: number;
}

export interface RespuestaInicioSesion {
  tokenAcceso: string;
  usuario: UsuarioSesion;
}

export interface UsuarioResumen {
  id: number;
  nombre: string;
  telefono: string;
  correo: string | null;
  rol: Rol;
  clase: ClaseUsuario;
  rolAsignado: RolAsignado | null;
  activo: boolean;
  creadoEn: string;
}

export interface FiltroUsuarios {
  busqueda?: string;
  rol?: Rol;
}

export interface SolicitudCrearUsuario {
  nombre: string;
  telefono: string;
  correo?: string;
  contrasena: string;
  rol?: Rol;
  rolId?: number;
  direccion?: string;
}

export interface SolicitudActualizarUsuario {
  nombre?: string;
  correo?: string | null;
  rol?: Rol;
  rolId?: number;
  activo?: boolean;
}

export interface SolicitudRestablecerContrasena {
  contrasena: string;
}

export interface SolicitudRegistroCliente {
  nombre: string;
  telefono: string;
  direccion: string;
  contrasena: string;
  correo?: string;
}
