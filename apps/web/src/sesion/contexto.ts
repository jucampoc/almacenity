import { createContext } from 'react';
import type { UsuarioSesion } from '@almacenity/tipos';

export interface ValorSesion {
  usuario: UsuarioSesion | null;
  cargando: boolean;
  iniciarSesion: (telefono: string, contrasena: string) => Promise<void>;
  cerrarSesion: () => void;
}

export const ContextoSesion = createContext<ValorSesion | null>(null);
