import { BadRequestException, Injectable } from '@nestjs/common';
import { hash } from 'bcryptjs';
import type { SolicitudAceptarInvitacion } from '@almacenity/tipos';
import { LimitesInvitacionesService } from '../../plataforma/limites/limites-invitaciones.service';
import {
  calcularHashToken,
  esFormatoDeToken,
} from '../../plataforma/verificacion-correo/token-verificacion';
import { excepcionEmpresaSuspendida } from '../../comun/suspension/empresa-suspendida';
import { InvitacionesRepository } from './invitaciones.repository';

export const MENSAJE_INVITACION_INVALIDA =
  'La invitación no es válida o ya no está vigente. Pide una nueva a quien te la envió.';
const COSTO_HASH = 10;

@Injectable()
export class InvitacionesService {
  constructor(
    private readonly repositorio: InvitacionesRepository,
    private readonly limites: LimitesInvitacionesService,
  ) {}

  async aceptar(
    solicitud: SolicitudAceptarInvitacion,
    empresaId: number,
    ip: string,
    empresaSuspendida = false,
  ): Promise<void> {
    if (empresaSuspendida) {
      throw excepcionEmpresaSuspendida();
    }
    const tokenHash = calcularHashToken(solicitud.token);
    const datosLimite = {
      ip,
      empresaId,
      telefono: solicitud.telefono,
      invitacion: tokenHash,
    };
    await this.limites.exigirAceptacion(datosLimite);
    const aceptada = !esFormatoDeToken(solicitud.token)
      ? null
      : await this.repositorio.aceptar({
          tokenHash,
          empresaId,
          telefono: solicitud.telefono,
          nombre: solicitud.nombre.trim(),
          contrasenaHash: await hash(solicitud.contrasena, COSTO_HASH),
        });
    if (aceptada?.resultado !== 'aceptada') {
      await this.limites.registrarFalloAceptacion(datosLimite);
      throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
    }
  }
}
