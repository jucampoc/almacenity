import {
  calcularPermisosEfectivos,
  esPermiso,
  type AjustePermisoUsuario,
  type Permiso,
  type Rol,
} from '@almacenity/tipos';
import type pg from 'pg';

export const ESTADO_SIN_BLOQUEOS = 'sin bloqueos';
export const ESTADO_REQUIERE_RESOLUCION = 'requiere resolución';
export const SALIDA_SIN_BLOQUEOS = 0;
export const SALIDA_ERROR = 1;
export const SALIDA_REQUIERE_RESOLUCION = 2;
export const OPCIONES_SOLO_LECTURA = '-c default_transaction_read_only=on';

const PERMISOS_RESERVADOS_DUENO: readonly string[] = ['usuarios.gestionar', 'roles.administrar'];
const ROLES_EMPLEADO: readonly Rol[] = ['encargada', 'empacador', 'distribuidor'];

export type TipoBloqueo =
  'dueno_con_ajustes' | 'cliente_con_ajustes' | 'empleado_con_permiso_de_dueno' | 'rol_desconocido';

export type TipoAviso = 'ajustes_sin_efecto_desarrollador' | 'permiso_desconocido';

export const RESOLUCION_POR_BLOQUEO: Record<TipoBloqueo, string> = {
  dueno_con_ajustes:
    'Solo hay un rol Dueño por empresa (D12): retira los ajustes del usuario o acepta que quede con los permisos del rol Dueño.',
  cliente_con_ajustes:
    'El rol Cliente tiene exactamente mis_pedidos.* (D13): retira los ajustes del usuario.',
  empleado_con_permiso_de_dueno:
    'Administrar usuarios y roles queda reservado a los dueños (D15): retira el permiso o cambia el usuario al rol de dueño.',
  rol_desconocido: 'El usuario tiene un rol que la migración no conoce: corrige el rol.',
};

export interface UsuarioConAjustes {
  empresaId: number;
  usuarioId: number;
  rol: string;
  activo: boolean;
  ajustes: AjustePermisoUsuario[];
}

export interface DiferenciaPermisos {
  agregados: string[];
  quitados: string[];
}

export interface Bloqueo {
  tipo: TipoBloqueo;
  empresaId: number;
  usuarioId: number;
  rol: string;
  activo: boolean;
  ajustes: AjustePermisoUsuario[];
  diferencia: DiferenciaPermisos;
  resolucion: string;
}

export interface Aviso {
  tipo: TipoAviso;
  empresaId: number;
  usuarioId: number;
  permisos: string[];
}

export interface RolDerivadoPrevisto {
  empresaId: number;
  rolBase: Rol;
  usuarioIds: number[];
  diferencia: DiferenciaPermisos;
}

export interface Revisado {
  empresas: number;
  usuarios: number;
  usuariosConAjustes: number;
  ajustes: number;
}

export interface ResultadoVerificacion {
  estado: typeof ESTADO_SIN_BLOQUEOS | typeof ESTADO_REQUIERE_RESOLUCION;
  revisado: Revisado;
  bloqueos: Bloqueo[];
  rolesDerivados: RolDerivadoPrevisto[];
  avisos: Aviso[];
}

function esRolConocido(rol: string): rol is Rol {
  return rol === 'desarrollador' || rol === 'dueno' || rol === 'cliente' || esEmpleado(rol);
}

function esEmpleado(rol: string): boolean {
  return (ROLES_EMPLEADO as readonly string[]).includes(rol);
}

function diferenciaEntre(efectivos: Permiso[], porDefecto: Permiso[]): DiferenciaPermisos {
  return {
    agregados: efectivos.filter(function (permiso) {
      return !porDefecto.includes(permiso);
    }),
    quitados: porDefecto.filter(function (permiso) {
      return !efectivos.includes(permiso);
    }),
  };
}

function cambia(diferencia: DiferenciaPermisos): boolean {
  return diferencia.agregados.length > 0 || diferencia.quitados.length > 0;
}

function ordenarAjustes(ajustes: AjustePermisoUsuario[]): AjustePermisoUsuario[] {
  return [...ajustes].sort(function (a, b) {
    return a.permiso < b.permiso ? -1 : a.permiso > b.permiso ? 1 : 0;
  });
}

export function clasificar(
  usuarios: UsuarioConAjustes[],
  revisado: Omit<Revisado, 'usuariosConAjustes' | 'ajustes'>,
): ResultadoVerificacion {
  const bloqueos: Bloqueo[] = [];
  const avisos: Aviso[] = [];
  const derivados = new Map<string, RolDerivadoPrevisto>();
  let totalAjustes = 0;
  let conAjustes = 0;

  for (const usuario of usuarios) {
    if (usuario.ajustes.length === 0) {
      continue;
    }
    conAjustes++;
    totalAjustes += usuario.ajustes.length;
    const ajustes = ordenarAjustes(usuario.ajustes);
    const base = {
      empresaId: usuario.empresaId,
      usuarioId: usuario.usuarioId,
      rol: usuario.rol,
      activo: usuario.activo,
      ajustes,
    };
    const desconocidos = ajustes
      .filter(function (ajuste) {
        return !esPermiso(ajuste.permiso);
      })
      .map(function (ajuste) {
        return ajuste.permiso;
      });
    if (desconocidos.length > 0) {
      avisos.push({
        tipo: 'permiso_desconocido',
        empresaId: usuario.empresaId,
        usuarioId: usuario.usuarioId,
        permisos: desconocidos,
      });
    }
    if (!esRolConocido(usuario.rol)) {
      bloqueos.push({
        ...base,
        tipo: 'rol_desconocido',
        diferencia: { agregados: [], quitados: [] },
        resolucion: RESOLUCION_POR_BLOQUEO.rol_desconocido,
      });
      continue;
    }
    if (usuario.rol === 'desarrollador') {
      avisos.push({
        tipo: 'ajustes_sin_efecto_desarrollador',
        empresaId: usuario.empresaId,
        usuarioId: usuario.usuarioId,
        permisos: ajustes.map(function (ajuste) {
          return ajuste.permiso;
        }),
      });
      continue;
    }
    const efectivos = calcularPermisosEfectivos(usuario.rol, ajustes);
    const diferencia = diferenciaEntre(efectivos, calcularPermisosEfectivos(usuario.rol, []));
    if (usuario.rol === 'cliente') {
      bloqueos.push({
        ...base,
        tipo: 'cliente_con_ajustes',
        diferencia,
        resolucion: RESOLUCION_POR_BLOQUEO.cliente_con_ajustes,
      });
      continue;
    }
    if (usuario.rol === 'dueno') {
      if (cambia(diferencia)) {
        bloqueos.push({
          ...base,
          tipo: 'dueno_con_ajustes',
          diferencia,
          resolucion: RESOLUCION_POR_BLOQUEO.dueno_con_ajustes,
        });
      }
      continue;
    }
    const reservados = efectivos.filter(function (permiso) {
      return PERMISOS_RESERVADOS_DUENO.includes(permiso);
    });
    if (reservados.length > 0) {
      bloqueos.push({
        ...base,
        tipo: 'empleado_con_permiso_de_dueno',
        diferencia,
        resolucion: RESOLUCION_POR_BLOQUEO.empleado_con_permiso_de_dueno,
      });
      continue;
    }
    if (!cambia(diferencia)) {
      continue;
    }
    const clave = `${usuario.empresaId}|${usuario.rol}|${efectivos.join(',')}`;
    const existente = derivados.get(clave);
    if (existente) {
      existente.usuarioIds.push(usuario.usuarioId);
    } else {
      derivados.set(clave, {
        empresaId: usuario.empresaId,
        rolBase: usuario.rol,
        usuarioIds: [usuario.usuarioId],
        diferencia,
      });
    }
  }

  return {
    estado: bloqueos.length > 0 ? ESTADO_REQUIERE_RESOLUCION : ESTADO_SIN_BLOQUEOS,
    revisado: { ...revisado, usuariosConAjustes: conAjustes, ajustes: totalAjustes },
    bloqueos,
    rolesDerivados: [...derivados.values()],
    avisos,
  };
}

export function codigoDeSalida(resultado: ResultadoVerificacion): number {
  return resultado.estado === ESTADO_SIN_BLOQUEOS
    ? SALIDA_SIN_BLOQUEOS
    : SALIDA_REQUIERE_RESOLUCION;
}

interface FilaAjuste {
  empresa_id: number;
  usuario_id: number;
  rol: string;
  activo: boolean;
  permiso: string;
  tipo: 'concedido' | 'quitado';
}

interface FilaConteo {
  empresas: number;
  usuarios: number;
}

export interface LecturaVerificacion {
  baseDeDatos: string;
  resultado: ResultadoVerificacion;
}

export async function verificarMigracionRoles(
  cliente: pg.ClientBase,
): Promise<LecturaVerificacion> {
  await cliente.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const base = await cliente.query<{ nombre: string }>('SELECT current_database() AS nombre');
    const conteo = await cliente.query<FilaConteo>(
      'SELECT (SELECT count(*)::int FROM empresas) AS empresas, (SELECT count(*)::int FROM usuarios) AS usuarios',
    );
    const filas = await cliente.query<FilaAjuste>(
      `SELECT u.empresa_id, u.id AS usuario_id, u.rol::text AS rol, u.activo, p.permiso, p.tipo::text AS tipo
       FROM usuarios u
       JOIN usuario_permisos p ON p.usuario_id = u.id
       ORDER BY u.empresa_id, u.id, p.permiso`,
    );
    const usuarios = new Map<number, UsuarioConAjustes>();
    for (const fila of filas.rows) {
      let usuario = usuarios.get(fila.usuario_id);
      if (!usuario) {
        usuario = {
          empresaId: fila.empresa_id,
          usuarioId: fila.usuario_id,
          rol: fila.rol,
          activo: fila.activo,
          ajustes: [],
        };
        usuarios.set(fila.usuario_id, usuario);
      }
      usuario.ajustes.push({ permiso: fila.permiso, tipo: fila.tipo });
    }
    return {
      baseDeDatos: base.rows[0].nombre,
      resultado: clasificar([...usuarios.values()], conteo.rows[0]),
    };
  } finally {
    await cliente.query('ROLLBACK');
  }
}
