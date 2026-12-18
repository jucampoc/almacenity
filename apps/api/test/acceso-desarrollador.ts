import { HttpException } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PERMISOS_DESARROLLADOR, type SolicitudActualizarUsuario } from '@almacenity/tipos';
import {
  ejecutarConContexto,
  fijarSesionEnContexto,
} from './../src/comun/contexto/contexto-peticion';
import { SeguridadService } from './../src/seguridad/seguridad.service';

export interface ResultadoCambio {
  status: number;
  body: { message: string | null };
}

export async function cambiarUsuarioComoDesarrollador(
  app: NestExpressApplication,
  empresaId: number,
  actorId: number,
  id: number,
  cambios: SolicitudActualizarUsuario,
): Promise<ResultadoCambio> {
  try {
    await ejecutarConContexto(function () {
      fijarSesionEnContexto(actorId, empresaId);
      return app.get(SeguridadService).actualizarUsuario(id, cambios, {
        sub: actorId,
        empresaId,
        nombre: 'Desarrollador de prueba',
        clase: 'desarrollador',
        rolAsignado: null,
        permisos: [...PERMISOS_DESARROLLADOR],
      });
    });
    return { status: 200, body: { message: null } };
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: { message: error.message } };
    }
    throw error;
  }
}
