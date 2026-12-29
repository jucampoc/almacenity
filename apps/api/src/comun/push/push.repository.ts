import { ConflictException, Injectable } from '@nestjs/common';
import type { SolicitudGuardarSuscripcionPush } from '@almacenity/tipos';
import { empresaExigida } from '../contexto/contexto-peticion';
import { PrismaService } from '../../prisma/prisma.service';
import { MENSAJE_SUSCRIPCION_AJENA } from './mensajes-push';
import type { DestinoPush } from './proveedor-push';
import { SELECCION_PERMISOS_DEL_ROL, type UsuarioConPermisosDelRol } from '../permisos/permisos';

export interface CandidatoPush extends UsuarioConPermisosDelRol {
  id: number;
  suscripcionesPush: DestinoPush[];
}

@Injectable()
export class PushRepository {
  constructor(private readonly prisma: PrismaService) {}

  async guardar(usuarioId: number, datos: SolicitudGuardarSuscripcionPush): Promise<void> {
    const empresaId = empresaExigida();
    await this.prisma.enEmpresa(async function (tx) {
      const claves = { usuarioId, p256dh: datos.p256dh, auth: datos.auth };
      await tx.suscripcionPush.createMany({
        data: [{ empresaId, endpoint: datos.endpoint, ...claves }],
        skipDuplicates: true,
      });
      const { count } = await tx.suscripcionPush.updateMany({
        where: { empresaId, endpoint: datos.endpoint },
        data: claves,
      });
      if (count === 0) {
        throw new ConflictException(MENSAJE_SUSCRIPCION_AJENA);
      }
    });
  }

  async eliminarDeUsuario(usuarioId: number, endpoint: string): Promise<void> {
    const empresaId = empresaExigida();
    await this.prisma.enEmpresa(function (tx) {
      return tx.suscripcionPush.deleteMany({ where: { empresaId, usuarioId, endpoint } });
    });
  }

  async eliminarPorEndpoints(endpoints: string[], empresaId: number): Promise<number> {
    const resultado = await this.prisma.enEmpresa(function (tx) {
      return tx.suscripcionPush.deleteMany({
        where: { empresaId, endpoint: { in: endpoints } },
      });
    });
    return resultado.count;
  }

  listarCandidatos(empresaId: number): Promise<CandidatoPush[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.usuario.findMany({
        where: { empresaId, activo: true, suscripcionesPush: { some: { empresaId } } },
        select: {
          id: true,
          ...SELECCION_PERMISOS_DEL_ROL,
          suscripcionesPush: {
            where: { empresaId },
            select: { endpoint: true, p256dh: true, auth: true },
            orderBy: { id: 'asc' },
          },
        },
        orderBy: { id: 'asc' },
      });
    });
  }
}
