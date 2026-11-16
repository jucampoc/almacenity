import { IsInt, IsPositive, Max, ValidateIf } from 'class-validator';
import type { SolicitudAsignarEntrega } from '@almacenity/tipos';
import { MENSAJES_ASIGNACION } from './mensajes-ventas';

export class AsignarEntregaDto implements SolicitudAsignarEntrega {
  @Max(2147483647, { message: MENSAJES_ASIGNACION.repartidorValido })
  @IsPositive({ message: MENSAJES_ASIGNACION.repartidorValido })
  @IsInt({ message: MENSAJES_ASIGNACION.repartidorValido })
  @ValidateIf(function (solicitud: AsignarEntregaDto) {
    return solicitud.repartidorId !== null;
  })
  repartidorId: number | null;
}
