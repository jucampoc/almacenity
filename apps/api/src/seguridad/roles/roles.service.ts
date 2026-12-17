import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  esPermiso,
  PERMISOS,
  PERMISOS_OBLIGATORIOS_DUENO,
  permisoAsignableAClase,
  type ClaseRolEmpresa,
  type Permiso,
  type RolEmpresa,
  type SolicitudActualizarRol,
  type SolicitudCrearRol,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { exigirAdministracionDeEmpresa } from '../administracion';
import type { Transaccion } from '../../prisma/prisma.service';
import {
  RolesRepository,
  type ConteoUsuariosRol,
  type EntradaHistorialRol,
  type FilaRol,
} from './roles.repository';

export const MENSAJE_ROL_INEXISTENTE = 'El rol no existe';
export const MENSAJE_ROL_REPETIDO = 'Ya existe un rol con ese nombre';
export const MENSAJE_NOMBRE_ROL = 'El nombre del rol debe tener entre 1 y 40 caracteres';
export const MENSAJE_PERMISOS_CLIENTE = 'Los permisos del rol Cliente no se pueden cambiar';
export const MENSAJE_OBLIGATORIOS_DUENO = `El rol Administrador de la empresa debe conservar ${PERMISOS_OBLIGATORIOS_DUENO.join(' y ')}`;
export const MENSAJE_ROL_PROTEGIDO =
  'El rol Administrador de la empresa y el rol Cliente no se pueden eliminar';
export const MENSAJE_VERSION_ROL = 'El rol cambió mientras lo editabas. Vuelve a cargarlo.';
export const MENSAJE_ROL_EN_USO = 'El rol no se puede eliminar mientras lo use una invitación';
const LONGITUD_MAXIMA_NOMBRE = 40;

export function mensajePermisosInexistentes(codigos: string[]): string {
  return `Estos permisos no existen: ${codigos.join(', ')}`;
}

export function mensajePermisosNoAsignables(codigos: string[]): string {
  return `Estos permisos no se pueden asignar a este rol: ${codigos.join(', ')}`;
}

export function mensajeRolConUsuarios(cantidad: number): string {
  const usuarios = cantidad === 1 ? '1 usuario asignado' : `${cantidad} usuarios asignados`;
  return `El rol tiene ${usuarios}. Asígnales otro rol antes de eliminarlo.`;
}

function normalizarNombre(nombre: string): string {
  const normalizado = nombre.trim().replace(/\s+/g, ' ');
  if (normalizado.length === 0 || normalizado.length > LONGITUD_MAXIMA_NOMBRE) {
    throw new BadRequestException(MENSAJE_NOMBRE_ROL);
  }
  return normalizado;
}

function validarPermisos(clase: ClaseRolEmpresa, permisos: string[]): Permiso[] {
  const unicos = [...new Set(permisos)];
  const inexistentes = unicos.filter(function (codigo) {
    return !esPermiso(codigo);
  });
  if (inexistentes.length > 0) {
    throw new BadRequestException(mensajePermisosInexistentes(inexistentes));
  }
  const noAsignables = unicos.filter(function (codigo) {
    return !permisoAsignableAClase(codigo, clase);
  });
  if (noAsignables.length > 0) {
    throw new BadRequestException(mensajePermisosNoAsignables(noAsignables));
  }
  if (
    clase === 'dueno' &&
    PERMISOS_OBLIGATORIOS_DUENO.some(function (permiso) {
      return !unicos.includes(permiso);
    })
  ) {
    throw new BadRequestException(MENSAJE_OBLIGATORIOS_DUENO);
  }
  return PERMISOS.filter(function (permiso) {
    return unicos.includes(permiso);
  });
}

export function aRolEmpresa(fila: FilaRol, conteo: ConteoUsuariosRol | undefined): RolEmpresa {
  const asignados = fila.permisos.map(function (permiso) {
    return permiso.permiso;
  });
  return {
    id: fila.id,
    nombre: fila.nombre,
    clase: fila.clase as ClaseRolEmpresa,
    protegido: fila.protegido,
    predeterminado: fila.predeterminado,
    permisos: PERMISOS.filter(function (permiso) {
      return asignados.includes(permiso);
    }),
    usuariosActivos: conteo?.activos ?? 0,
    usuariosInactivos: conteo?.inactivos ?? 0,
    version: fila.actualizadoEn.toISOString(),
  };
}

@Injectable()
export class RolesService {
  constructor(private readonly repositorio: RolesRepository) {}

  async listar(): Promise<RolEmpresa[]> {
    const [roles, conteos] = await this.repositorio.listar();
    return roles.map(function (fila) {
      return aRolEmpresa(
        fila,
        conteos.find(function (conteo) {
          return conteo.rolId === fila.id;
        }),
      );
    });
  }

  obtener(id: number): Promise<RolEmpresa> {
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(function (tx) {
      return leer(repositorio, tx, id);
    });
  }

  crear(solicitud: SolicitudCrearRol, actor: UsuarioAutenticado): Promise<RolEmpresa> {
    exigirAdministracionDeEmpresa(actor);
    const nombre = normalizarNombre(solicitud.nombre);
    const permisos = validarPermisos('empleado', solicitud.permisos);
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearNombres(tx);
      if (await repositorio.existeNombre(tx, nombre, null)) {
        throw new ConflictException(MENSAJE_ROL_REPETIDO);
      }
      const id = await repositorio.crear(tx, nombre);
      await repositorio.agregarPermisos(tx, id, permisos, actor.sub);
      await repositorio.registrarHistorial(tx, [
        { rolId: id, nombreRol: nombre, accion: 'creado', realizadoPorId: actor.sub },
        ...permisos.map(function (permiso): EntradaHistorialRol {
          return {
            rolId: id,
            nombreRol: nombre,
            accion: 'permiso_agregado',
            permiso,
            realizadoPorId: actor.sub,
          };
        }),
      ]);
      return leer(repositorio, tx, id);
    });
  }

  actualizar(
    id: number,
    solicitud: SolicitudActualizarRol,
    actor: UsuarioAutenticado,
  ): Promise<RolEmpresa> {
    exigirAdministracionDeEmpresa(actor);
    const nombreNuevo =
      solicitud.nombre === undefined ? undefined : normalizarNombre(solicitud.nombre);
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      if (nombreNuevo !== undefined) {
        await repositorio.bloquearNombres(tx);
      }
      const rol = await repositorio.bloquear(tx, id);
      if (!rol) {
        throw new NotFoundException(MENSAJE_ROL_INEXISTENTE);
      }
      const clase = rol.clase as ClaseRolEmpresa;
      if (solicitud.permisos !== undefined && clase === 'cliente') {
        throw new BadRequestException(MENSAJE_PERMISOS_CLIENTE);
      }
      const deseados =
        solicitud.permisos === undefined ? undefined : validarPermisos(clase, solicitud.permisos);
      const actual = (await repositorio.buscar(tx, id)) as FilaRol;
      const actuales = actual.permisos.map(function (fila) {
        return fila.permiso;
      });
      const agregados = (deseados ?? []).filter(function (permiso) {
        return !actuales.includes(permiso);
      });
      const quitados =
        deseados === undefined
          ? []
          : actuales.filter(function (permiso) {
              return !(deseados as string[]).includes(permiso);
            });
      const renombra = nombreNuevo !== undefined && nombreNuevo !== rol.nombre;
      if (!renombra && agregados.length === 0 && quitados.length === 0) {
        return leer(repositorio, tx, id);
      }
      if (rol.actualizadoEn.toISOString() !== solicitud.versionEsperada) {
        throw new ConflictException({
          message: MENSAJE_VERSION_ROL,
          version: rol.actualizadoEn.toISOString(),
        });
      }
      const nombre = renombra ? nombreNuevo : rol.nombre;
      if (renombra) {
        if (await repositorio.existeNombre(tx, nombre, id)) {
          throw new ConflictException(MENSAJE_ROL_REPETIDO);
        }
        await repositorio.actualizarNombre(tx, id, nombre);
      } else {
        await repositorio.tocar(tx, id);
      }
      await repositorio.quitarPermisos(tx, id, quitados);
      await repositorio.agregarPermisos(tx, id, agregados, actor.sub);
      await repositorio.registrarHistorial(tx, [
        ...(renombra
          ? [
              {
                rolId: id,
                nombreRol: nombre,
                accion: 'renombrado' as const,
                realizadoPorId: actor.sub,
              },
            ]
          : []),
        ...quitados.map(function (permiso): EntradaHistorialRol {
          return {
            rolId: id,
            nombreRol: nombre,
            accion: 'permiso_quitado',
            permiso,
            realizadoPorId: actor.sub,
          };
        }),
        ...agregados.map(function (permiso): EntradaHistorialRol {
          return {
            rolId: id,
            nombreRol: nombre,
            accion: 'permiso_agregado',
            permiso,
            realizadoPorId: actor.sub,
          };
        }),
      ]);
      return leer(repositorio, tx, id);
    });
  }

  eliminar(id: number, actor: UsuarioAutenticado): Promise<void> {
    exigirAdministracionDeEmpresa(actor);
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      const rol = await repositorio.bloquear(tx, id);
      if (!rol) {
        throw new NotFoundException(MENSAJE_ROL_INEXISTENTE);
      }
      if (rol.protegido) {
        throw new ConflictException(MENSAJE_ROL_PROTEGIDO);
      }
      const conteo = await repositorio.contarUsuarios(tx, id);
      const asignados = conteo.activos + conteo.inactivos;
      if (asignados > 0) {
        throw new ConflictException(mensajeRolConUsuarios(asignados));
      }
      if (!(await repositorio.moverInvitaciones(tx, id))) {
        throw new ConflictException(MENSAJE_ROL_EN_USO);
      }
      await repositorio.registrarHistorial(tx, [
        { rolId: id, nombreRol: rol.nombre, accion: 'eliminado', realizadoPorId: actor.sub },
      ]);
      await repositorio.eliminar(tx, id);
    });
  }
}

async function leer(
  repositorio: RolesRepository,
  tx: Transaccion,
  id: number,
): Promise<RolEmpresa> {
  const fila = await repositorio.buscar(tx, id);
  if (!fila) {
    throw new NotFoundException(MENSAJE_ROL_INEXISTENTE);
  }
  return aRolEmpresa(fila, await repositorio.contarUsuarios(tx, id));
}
