import { Injectable } from '@nestjs/common';
import type { FiltroEmpleados, Permiso } from '@almacenity/tipos';
import { ClaseUsuario, Prisma } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SELECCION_ROL_ASIGNADO,
  type Transaccion,
  type UsuarioConRol,
} from '../seguridad.repository';

export const PERMISO_GESTION_EMPLEADOS: Permiso = 'empleados.gestionar';

export interface CambiosEmpleado {
  nombre?: string;
  activo?: boolean;
}

interface EmpleadoBloqueado {
  id: number;
  rolId: number;
}

function condicionEmpleadoComun(): Prisma.UsuarioWhereInput {
  return {
    empresaId: empresaExigida(),
    clase: ClaseUsuario.empleado,
    activadaEn: { not: null },
    rolAsignado: { is: { permisos: { none: { permiso: PERMISO_GESTION_EMPLEADOS } } } },
  };
}

@Injectable()
export class EmpleadosRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarComunes(filtro: FiltroEmpleados): Promise<UsuarioConRol[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        include: { rolAsignado: SELECCION_ROL_ASIGNADO },
        where: {
          ...condicionEmpleadoComun(),
          OR: filtro.busqueda
            ? [
                { nombre: { contains: filtro.busqueda, mode: 'insensitive' } },
                { telefono: { contains: filtro.busqueda } },
              ]
            : undefined,
        },
        orderBy: { nombre: 'asc' },
      });
    });
  }

  buscarComun(id: number): Promise<UsuarioConRol | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findFirst({
        include: { rolAsignado: SELECCION_ROL_ASIGNADO },
        where: { ...condicionEmpleadoComun(), id },
      });
    });
  }

  async bloquearComun(tx: Transaccion, id: number): Promise<EmpleadoBloqueado | null> {
    const empresaId = empresaExigida();
    const usuarios = await tx.$queryRaw<EmpleadoBloqueado[]>`
      SELECT id, rol_id AS "rolId"
      FROM usuarios
      WHERE id = ${id} AND empresa_id = ${empresaId} AND clase = 'empleado' AND rol_id IS NOT NULL
        AND activada_en IS NOT NULL
      FOR UPDATE`;
    const usuario = usuarios[0];
    if (!usuario) {
      return null;
    }
    const roles = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM roles
      WHERE id = ${usuario.rolId} AND empresa_id = ${empresaId}
      FOR SHARE`;
    if (roles.length === 0) {
      return null;
    }
    const administrativos = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM rol_permisos
      WHERE rol_id = ${usuario.rolId} AND empresa_id = ${empresaId}
        AND permiso = ${PERMISO_GESTION_EMPLEADOS}`;
    return administrativos.length === 0 ? usuario : null;
  }

  actualizar(tx: Transaccion, id: number, cambios: CambiosEmpleado): Promise<UsuarioConRol> {
    return tx.usuario.update({
      where: { id, empresaId: empresaExigida() },
      data: cambios,
      include: { rolAsignado: SELECCION_ROL_ASIGNADO },
    });
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }
}
