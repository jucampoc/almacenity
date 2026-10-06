export const ROLES = ['dueno', 'encargada', 'empacador', 'distribuidor', 'cliente'] as const;

export type Rol = (typeof ROLES)[number];

export interface SolicitudInicioSesion {
  telefono: string;
  contrasena: string;
}

export interface UsuarioSesion {
  id: number;
  nombre: string;
  rol: Rol;
}

export interface CargaToken {
  sub: number;
  nombre: string;
  rol: Rol;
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
  rol: Rol;
  direccion?: string;
}

export interface SolicitudActualizarUsuario {
  nombre?: string;
  correo?: string | null;
  rol?: Rol;
  activo?: boolean;
}

export interface SolicitudRestablecerContrasena {
  contrasena: string;
}
