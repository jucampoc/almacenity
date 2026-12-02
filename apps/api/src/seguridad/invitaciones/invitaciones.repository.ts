import { Injectable } from '@nestjs/common';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../../prisma/prisma.service';

export interface DatosAceptacionInvitacion {
  tokenHash: string;
  empresaId: number;
  telefono: string;
  nombre: string;
  contrasenaHash: string;
}

export interface InvitacionAceptada {
  resultado: 'aceptada' | 'invalida';
  usuarioId: number | null;
}

@Injectable()
export class InvitacionesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async aceptar(datos: DatosAceptacionInvitacion): Promise<InvitacionAceptada | null> {
    const filas = await this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      datos.empresaId,
      function (tx) {
        return tx.$queryRaw<InvitacionAceptada[]>`
          SELECT "resultado", "usuario_id" AS "usuarioId"
          FROM public.aceptar_invitacion_dueno(${datos.tokenHash}, ${datos.empresaId}::integer,
            ${datos.telefono}, ${datos.nombre}, ${datos.contrasenaHash})`;
      },
    );
    return filas[0] ?? null;
  }
}
