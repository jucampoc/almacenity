import { ValidateIf } from 'class-validator';
import type { SolicitudActualizarPerfil } from '@almacenity/tipos';
import { ReglasTelefono } from './reglas-datos';

export class ActualizarPerfilDto implements SolicitudActualizarPerfil {
  @ReglasTelefono()
  @ValidateIf(function (solicitud: ActualizarPerfilDto) {
    return solicitud.telefono !== undefined;
  })
  telefono?: string;
}
