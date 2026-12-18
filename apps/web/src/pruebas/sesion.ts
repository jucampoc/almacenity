import {
  PERMISOS_DESARROLLADOR,
  PERMISOS_ROL_PREDETERMINADO,
  type ClaseUsuario,
  type PerfilUsuario,
  type RolAsignado,
  type RolPredeterminado,
  type UsuarioSesion,
} from '@almacenity/tipos';
import type { ValorSesion } from '../sesion/contexto';

export type RolDePrueba = RolPredeterminado | 'desarrollador';

export interface UsuarioDePrueba {
  id: number;
  nombre: string;
  rolPredeterminado: RolDePrueba;
  permisos?: string[];
  empresaSuspendida?: boolean;
  rolAsignado?: RolAsignado | null;
}

type ValoresSesion = Omit<Partial<ValorSesion>, 'usuario'> & {
  usuario?: UsuarioDePrueba | PerfilUsuario | null;
};

const ROL_ASIGNADO: Record<RolPredeterminado, RolAsignado> = {
  dueno: { id: 1, nombre: 'Dueño', clase: 'dueno' },
  encargada: { id: 2, nombre: 'Encargada', clase: 'empleado' },
  empacador: { id: 3, nombre: 'Empacador', clase: 'empleado' },
  distribuidor: { id: 4, nombre: 'Distribuidor', clase: 'empleado' },
  cliente: { id: 5, nombre: 'Cliente', clase: 'cliente' },
  empleado: { id: 6, nombre: 'Empleado', clase: 'empleado' },
  administrador_tienda: { id: 7, nombre: 'Administrador de tienda', clase: 'empleado' },
};

export function claseDePrueba(rol: RolDePrueba): ClaseUsuario {
  return rol === 'desarrollador' ? 'desarrollador' : ROL_ASIGNADO[rol].clase;
}

export function rolAsignadoDePrueba(rol: RolDePrueba): RolAsignado | null {
  return rol === 'desarrollador' ? null : ROL_ASIGNADO[rol];
}

export function permisosDePrueba(rol: RolDePrueba): string[] {
  return rol === 'desarrollador'
    ? [...PERMISOS_DESARROLLADOR]
    : [...PERMISOS_ROL_PREDETERMINADO[rol]];
}

export function crearPerfil(usuario: UsuarioDePrueba | PerfilUsuario): PerfilUsuario {
  if (!('rolPredeterminado' in usuario)) {
    return usuario;
  }
  const { rolPredeterminado, permisos, rolAsignado, ...datos } = usuario;
  return {
    ...datos,
    clase: claseDePrueba(rolPredeterminado),
    rolAsignado: rolAsignado !== undefined ? rolAsignado : rolAsignadoDePrueba(rolPredeterminado),
    permisos: permisos ?? permisosDePrueba(rolPredeterminado),
  };
}

export function crearSesion(valores: ValoresSesion = {}): ValorSesion {
  const { usuario, ...resto } = valores;
  return {
    cargando: false,
    iniciarSesion: vi.fn(),
    iniciarSesionCentral: vi.fn(),
    aplicarResultadoCentral: vi.fn(),
    ingresoMfa: null,
    completarAcceso: vi.fn(),
    descartarIngresoMfa: vi.fn(),
    sesionCentral: false,
    establecerSesion: vi.fn(),
    cerrarSesion: vi.fn(),
    refrescarSesion: vi.fn(),
    actualizarUsuario: vi.fn(),
    ...resto,
    usuario: usuario ? crearPerfil(usuario) : null,
  };
}

export function usuarioSesion(usuario: UsuarioDePrueba): UsuarioSesion {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    clase: claseDePrueba(usuario.rolPredeterminado),
  };
}
