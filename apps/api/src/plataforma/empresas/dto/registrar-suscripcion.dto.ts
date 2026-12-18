import { IsDefined, IsInt, Max, Min } from 'class-validator';
import type { SolicitudRegistrarSuscripcion } from '@almacenity/tipos';

export class RegistrarSuscripcionDto implements SolicitudRegistrarSuscripcion {
  @Max(2_147_483_647, { message: 'El plan no es válido' })
  @Min(1, { message: 'El plan no es válido' })
  @IsInt({ message: 'El plan no es válido' })
  @IsDefined({ message: 'El plan es obligatorio' })
  planId: number;
}
