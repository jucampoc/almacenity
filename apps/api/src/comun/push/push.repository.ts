import { ConflictException, Injectable } from '@nestjs/common';
import type { Rol, SolicitudGuardarSuscripcionPush } from '@almacenity/tipos';
import { empresaExigida } from '../contexto/contexto-peticion';
import { restriccionUnica, violaRestriccionUnica } from '../prisma/restriccion-unica';
import { PrismaService } from '../../prisma/prisma.service';
import { MENSAJE_SUSCRIPCION_AJENA } from './mensajes-push';
import type { DestinoPush } from './proveedor-push';
import { SELECCION_PERMISOS_DEL_ROL, type UsuarioConPermisosDelRol } from '../permisos/permisos';

export interface CandidatoPush extends UsuarioConPermisosDelRol {
  id: number;
  rol: Rol;
  suscripcionesPush: DestinoPush[];
}

@Injectable()
export class PushRepository {
  constructor(private readonly prisma: PrismaService) {}

  async guardar(usuarioId: number, datos: SolicitudGuardarSuscripcionPush): Promise<void> {
    const empresaId = empresaExigida();
    try {
      await this.prisma.enEmpresa(async function (tx) {
        await tx.suscripcionPush.upsert({
          where: { endpoint: datos.endpoint, empresaId },
          create: {
            empresaId,
            usuarioId,
            endpoint: datos.endpoint,
            p256dh: datos.p256dh,
            auth: datos.auth,
          },
          update: { usuarioId, p256dh: datos.p256dh, auth: datos.auth },
        });
        const guardada = await tx.suscripcionPush.findUnique({
          where: { endpoint: datos.endpoint },
          select: { empresaId: true },
        });
        if (guardada?.empresaId !== empresaId) {
          throw new ConflictException(MENSAJE_SUSCRIPCION_AJENA);
        }
      });
    } catch (error) {
      if (violaRestriccionUnica(restriccionUnica(error), 'suscripciones_push', 'endpoint')) {
        throw new ConflictException(MENSAJE_SUSCRIPCION_AJENA);
      }
      throw error;
    }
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
          rol: true,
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
