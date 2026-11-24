import { Injectable } from '@nestjs/common';
import type { AjustePermisoUsuario, Rol, SolicitudGuardarSuscripcionPush } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import type { DestinoPush } from './proveedor-push';

export interface CandidatoPush {
  id: number;
  rol: Rol;
  permisos: AjustePermisoUsuario[];
  suscripcionesPush: DestinoPush[];
}

@Injectable()
export class PushRepository {
  constructor(private readonly prisma: PrismaService) {}

  async guardar(usuarioId: number, datos: SolicitudGuardarSuscripcionPush): Promise<void> {
    await this.prisma.enEmpresa(function (tx) {
      return tx.suscripcionPush.upsert({
        where: { endpoint: datos.endpoint },
        create: { usuarioId, endpoint: datos.endpoint, p256dh: datos.p256dh, auth: datos.auth },
        update: { usuarioId, p256dh: datos.p256dh, auth: datos.auth },
      });
    });
  }

  async eliminarDeUsuario(usuarioId: number, endpoint: string): Promise<void> {
    await this.prisma.enEmpresa(function (tx) {
      return tx.suscripcionPush.deleteMany({ where: { usuarioId, endpoint } });
    });
  }

  async eliminarPorEndpoints(endpoints: string[]): Promise<number> {
    const resultado = await this.prisma.enEmpresa(function (tx) {
      return tx.suscripcionPush.deleteMany({ where: { endpoint: { in: endpoints } } });
    });
    return resultado.count;
  }

  listarCandidatos(): Promise<CandidatoPush[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        where: { activo: true, suscripcionesPush: { some: {} } },
        select: {
          id: true,
          rol: true,
          permisos: { select: { permiso: true, tipo: true } },
          suscripcionesPush: {
            select: { endpoint: true, p256dh: true, auth: true },
            orderBy: { id: 'asc' },
          },
        },
        orderBy: { id: 'asc' },
      });
    });
  }
}
