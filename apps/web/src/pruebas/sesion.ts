import {
  PERMISOS_POR_ROL,
  type ClaseUsuario,
  type PerfilUsuario,
  type Rol,
  type UsuarioSesion,
} from '@almacenity/tipos';
import type { ValorSesion } from '../sesion/contexto';

type ValoresSesion = Omit<Partial<ValorSesion>, 'usuario'> & {
  usuario?: UsuarioSesion | PerfilUsuario | null;
};

function claseDelRol(rol: Rol): ClaseUsuario {
  if (rol === 'desarrollador' || rol === 'dueno' || rol === 'cliente') {
    return rol;
  }
  return 'empleado';
}

export function crearPerfil(usuario: UsuarioSesion | PerfilUsuario): PerfilUsuario {
  return {
    ...usuario,
    clase: 'clase' in usuario && usuario.clase ? usuario.clase : claseDelRol(usuario.rol),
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
