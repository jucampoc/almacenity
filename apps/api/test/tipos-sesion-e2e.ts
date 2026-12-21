import type { UsuarioSesion } from '@almacenity/tipos';

/** Fixture histórico de respuesta usado por algunas pruebas de transición. */
export interface RespuestaSesionCuentaE2e {
  tokenAcceso: string;
  usuario: UsuarioSesion;
}
