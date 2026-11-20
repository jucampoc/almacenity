import { IsBoolean, IsDefined } from 'class-validator';
import type { SolicitudMarcarLineaEmpaque } from '@almacenity/tipos';

export const MENSAJES_MARCAR_LINEA = {
  empacadaObligatoria: 'Indica si el producto quedó empacado',
  empacadaBooleano: 'El campo empacada debe ser verdadero o falso',
};

export class MarcarLineaEmpaqueDto implements SolicitudMarcarLineaEmpaque {
  @IsBoolean({ message: MENSAJES_MARCAR_LINEA.empacadaBooleano })
  @IsDefined({ message: MENSAJES_MARCAR_LINEA.empacadaObligatoria })
  empacada: boolean;
}
