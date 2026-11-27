import { ambitoDe, esPermiso, type Permiso } from '@almacenity/tipos';
import type pg from 'pg';
import {
  permisosEfectivosAnteriores,
  type AjusteAnterior,
  type RolAnterior,
} from './modelo-anterior-roles';

export const ESTADO_SIN_BLOQUEOS = 'sin bloqueos';
export const ESTADO_REQUIERE_RESOLUCION = 'requiere resolución';
export const SALIDA_SIN_BLOQUEOS = 0;
export const SALIDA_ERROR = 1;
export const SALIDA_REQUIERE_RESOLUCION = 2;
export const OPCIONES_SOLO_LECTURA = '-c default_transaction_read_only=on';

const ROLES_EMPLEADO: readonly RolAnterior[] = ['encargada', 'empacador', 'distribuidor'];

export type TipoBloqueo =
  | 'dueno_con_ajustes'
  | 'cliente_con_ajustes'
  | 'empleado_con_permiso_de_dueno'
  | 'rol_desconocido'
  | 'ajuste_sin_historial';

export type TipoAviso = 'ajustes_sin_efecto_desarrollador' | 'permiso_desconocido';

export const RESOLUCION_POR_BLOQUEO: Record<TipoBloqueo, string> = {
  dueno_con_ajustes:
    'Solo hay un rol Dueño por empresa (D12): retira los ajustes del usuario o acepta que quede con los permisos del rol Dueño.',
  cliente_con_ajustes:
    'El rol Cliente tiene exactamente mis_pedidos.* (D13): retira los ajustes del usuario.',
  empleado_con_permiso_de_dueno:
    'Administrar usuarios y roles queda reservado a los dueños (D15): retira el permiso o cambia el usuario al rol de dueño.',
  rol_desconocido: 'El usuario tiene un rol que la migración no conoce: corrige el rol.',
  ajuste_sin_historial:
    'La fase 27 borra los ajustes individuales y estos no tienen su acción en el historial de permisos: decide con el dueño si se registran en el historial o se retiran antes de desplegar.',
};

export interface UsuarioConAjustes {
  empresaId: number;
  usuarioId: number;
  rol: string;
  activo: boolean;
  ajustes: AjusteAnterior[];
  sinHistorial?: string[];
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
  ajustes: AjusteAnterior[];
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
  rolBase: RolAnterior;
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

function esRolConocido(rol: string): rol is RolAnterior {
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

function ordenarAjustes(ajustes: AjusteAnterior[]): AjusteAnterior[] {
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
    const sinHistorial = [...(usuario.sinHistorial ?? [])].sort();
    if (sinHistorial.length > 0) {
      bloqueos.push({
        ...base,
        tipo: 'ajuste_sin_historial',
        ajustes: ajustes.filter(function (ajuste) {
          return sinHistorial.includes(ajuste.permiso);
        }),
        diferencia: { agregados: [], quitados: [] },
        resolucion: RESOLUCION_POR_BLOQUEO.ajuste_sin_historial,
      });
    }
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
    const efectivos = permisosEfectivosAnteriores(usuario.rol, ajustes);
    const diferencia = diferenciaEntre(efectivos, permisosEfectivosAnteriores(usuario.rol, []));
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
      return ambitoDe(permiso) === 'dueno';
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
  sin_historial: boolean;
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
      `SELECT u.empresa_id, u.id AS usuario_id, u.rol::text AS rol, u.activo, p.permiso, p.tipo::text AS tipo,
         NOT EXISTS (
           SELECT 1 FROM usuario_permisos_historial h
           WHERE h.empresa_id = p.empresa_id AND h.usuario_id = p.usuario_id AND h.permiso = p.permiso
             AND h.accion::text = CASE p.tipo::text WHEN 'concedido' THEN 'conceder' ELSE 'quitar' END
         ) AS sin_historial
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
      if (fila.sin_historial) {
        usuario.sinHistorial = [...(usuario.sinHistorial ?? []), fila.permiso];
      }
    }
    return {
      baseDeDatos: base.rows[0].nombre,
      resultado: clasificar([...usuarios.values()], conteo.rows[0]),
    };
  } finally {
    await cliente.query('ROLLBACK');
  }
}
