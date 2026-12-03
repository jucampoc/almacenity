import { createContext } from 'react';
import type { PerfilUsuario, RespuestaInicioSesion } from '@almacenity/tipos';

export interface ValorSesion {
  usuario: PerfilUsuario | null;
  cargando: boolean;
  iniciarSesion: (telefono: string, contrasena: string) => Promise<void>;
  iniciarSesionCentral: (
    codigoEmpresa: string,
    correo: string,
    contrasena: string,
  ) => Promise<void>;
  sesionCentral: boolean;
  establecerSesion: (respuesta: RespuestaInicioSesion) => Promise<void>;
  cerrarSesion: () => void;
  refrescarSesion: () => Promise<void>;
  actualizarUsuario: (perfil: PerfilUsuario) => void;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);
