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
