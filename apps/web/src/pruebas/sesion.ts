import { PERMISOS_POR_ROL, type PerfilUsuario, type UsuarioSesion } from '@almacenity/tipos';
import type { ValorSesion } from '../sesion/contexto';

type ValoresSesion = Omit<Partial<ValorSesion>, 'usuario'> & {
  usuario?: UsuarioSesion | PerfilUsuario | null;
};

export function crearPerfil(usuario: UsuarioSesion | PerfilUsuario): PerfilUsuario {
  return {
    ...usuario,
    permisos: 'permisos' in usuario ? usuario.permisos : [...PERMISOS_POR_ROL[usuario.rol]],
  };
}

export function crearSesion(valores: ValoresSesion = {}): ValorSesion {
  const { usuario, ...resto } = valores;
  return {
    cargando: false,
    iniciarSesion: vi.fn(),
    establecerSesion: vi.fn(),
    cerrarSesion: vi.fn(),
    refrescarSesion: vi.fn(),
    actualizarUsuario: vi.fn(),
    ...resto,
    usuario: usuario ? crearPerfil(usuario) : null,
  };
}
