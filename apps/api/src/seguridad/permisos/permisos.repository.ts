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

@Injectable()
export class PermisosRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarUsuarioConAjustes(id: number): Promise<UsuarioConAjustes | null> {
    return this.prisma.usuario.findUnique({
      where: { id },
      select: SELECCION_PERMISOS_USUARIO,
    });
  }
}
