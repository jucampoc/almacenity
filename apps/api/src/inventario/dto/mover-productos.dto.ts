import { IsDefined, IsInt, IsPositive } from 'class-validator';
import type { SolicitudMoverProductos } from '@almacenity/tipos';
import { MENSAJES_INVENTARIO } from './mensajes-inventario';

export class MoverProductosDto implements SolicitudMoverProductos {
  @IsPositive({ message: MENSAJES_INVENTARIO.categoriaDestinoEntero })
  @IsInt({ message: MENSAJES_INVENTARIO.categoriaDestinoEntero })
  @IsDefined({ message: MENSAJES_INVENTARIO.categoriaDestinoObligatoria })
  categoriaDestinoId: number;
}
