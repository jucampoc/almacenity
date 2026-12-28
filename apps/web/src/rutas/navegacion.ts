export interface EstadoInicioSesion {
  origen: string;
  aviso?: string;
}

export const AVISO_CONTRASENA_CAMBIADA =
  'Cambiaste tu contraseña y se cerraron todas tus sesiones. Entra con la contraseña nueva.';

export const RUTA_INICIO = '/inicio';
export const RUTA_MI_CUENTA = '/mi-cuenta';
export const RUTA_PERFIL = '/perfil';
export const RUTA_OLVIDE_CONTRASENA = '/olvide-mi-contrasena';
export const RUTA_RECUPERAR_CUENTA = '/recuperar-cuenta';
