import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { empresaExigida } from '../../comun/contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_PERMISOS_USUARIO = {
  id: true,
  clase: true,
  rolAsignado: {
    select: { id: true, nombre: true, clase: true, permisos: { select: { permiso: true } } },
  },
} satisfies Prisma.UsuarioSelect;

export type UsuarioConRolYPermisos = Prisma.UsuarioGetPayload<{
  select: typeof SELECCION_PERMISOS_USUARIO;
}>;

const SELECCION_HISTORIAL = {
  id: true,
  permiso: true,
  accion: true,
  fecha: true,
  usuario: { select: { id: true, nombre: true } },
  realizadoPor: { select: { id: true, nombre: true } },
} satisfies Prisma.UsuarioPermisoHistorialSelect;

export type EntradaHistorialConUsuarios = Prisma.UsuarioPermisoHistorialGetPayload<{
  select: typeof SELECCION_HISTORIAL;
}>;

export interface ConsultaHistorialPermisos {
  usuarioId: number;
  saltar: number;
  tomar: number;
}

@Injectable()
export class PermisosRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioConRol(id: number): Promise<UsuarioConRolYPermisos | null> {
    return this.prisma.enEmpresa(async function (tx) {
      return tx.usuario.findFirst({
        where: { id, empresaId: empresaExigida(), activadaEn: { not: null } },
        select: SELECCION_PERMISOS_USUARIO,
      });
    });
  }

  async existeUsuario(id: number): Promise<boolean> {
    const usuario = await this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findFirst({
        where: { id, empresaId: empresaExigida(), activadaEn: { not: null } },
        select: { id: true },
      });
    });
    return usuario !== null;
  }

  listarHistorial(
    consulta: ConsultaHistorialPermisos,
  ): Promise<[EntradaHistorialConUsuarios[], number]> {
    const where: Prisma.UsuarioPermisoHistorialWhereInput = {
      empresaId: empresaExigida(),
      usuarioId: consulta.usuarioId,
    };
    return this.prisma.enEmpresaPorLotes(function (cliente) {
      return [
        cliente.usuarioPermisoHistorial.findMany({
          where,
          select: SELECCION_HISTORIAL,
          orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
          skip: consulta.saltar,
          take: consulta.tomar,
        }),
        cliente.usuarioPermisoHistorial.count({ where }),
      ];
    });
  }
}
