import { IsDefined, IsInt, Max, Min } from 'class-validator';
import type { SolicitudActualizarVariante } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class ActualizarVarianteDto implements SolicitudActualizarVariante {
  @Max(1000000, { message: MENSAJES_INVENTARIO.stockMinimoMaximo })
  @Min(0, { message: MENSAJES_INVENTARIO.stockMinimoMinimo })
  @IsInt({ message: MENSAJES_INVENTARIO.stockMinimoEntero })
  @IsDefined({ message: MENSAJES_INVENTARIO.stockMinimoObligatorio })
  stockMinimo: number;
}
