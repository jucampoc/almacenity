import { IsDefined, IsISO8601 } from 'class-validator';
import type { SolicitudEditarPedido } from '@almacenity/tipos';
import { LineasPedidoDto } from './crear-pedido-cliente.dto';
import { MENSAJES_EDICION } from './mensajes-ventas';

export class EditarPedidoDto extends LineasPedidoDto implements SolicitudEditarPedido {
  @IsISO8601({ strict: true }, { message: MENSAJES_EDICION.versionFormato })
  @IsDefined({ message: MENSAJES_EDICION.versionObligatoria })
  versionEsperada: string;
}
