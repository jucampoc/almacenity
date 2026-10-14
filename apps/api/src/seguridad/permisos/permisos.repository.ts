import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const SELECCION_PERMISOS_USUARIO = {
  id: true,
  rol: true,
  permisos: {
    select: {
      permiso: true,
      tipo: true,
      actualizadoEn: true,
      asignadoPor: { select: { id: true, nombre: true } },
    },
    orderBy: { permiso: 'asc' },
  },
} satisfies Prisma.UsuarioSelect;

export type UsuarioConAjustes = Prisma.UsuarioGetPayload<{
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

  buscarUsuarioConAjustes(id: number): Promise<UsuarioConAjustes | null> {
    return this.prisma.usuario.findUnique({
      where: { id },
      select: SELECCION_PERMISOS_USUARIO,
    });
  }

  async existeUsuario(id: number): Promise<boolean> {
    const usuario = await this.prisma.usuario.findUnique({ where: { id }, select: { id: true } });
    return usuario !== null;
  }

  listarHistorial(
    consulta: ConsultaHistorialPermisos,
  ): Promise<[EntradaHistorialConUsuarios[], number]> {
    const where: Prisma.UsuarioPermisoHistorialWhereInput = { usuarioId: consulta.usuarioId };
    return this.prisma.$transaction([
      this.prisma.usuarioPermisoHistorial.findMany({
        where,
        select: SELECCION_HISTORIAL,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        skip: consulta.saltar,
        take: consulta.tomar,
      }),
      this.prisma.usuarioPermisoHistorial.count({ where }),
    ]);
  }
}
