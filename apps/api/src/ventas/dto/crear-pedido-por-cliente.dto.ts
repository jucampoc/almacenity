import { IsDefined, IsInt, IsPositive } from 'class-validator';
import type { SolicitudCrearPedidoPorCliente } from '@almacenity/tipos';
import { PedidoNuevoDto } from './crear-pedido-cliente.dto';
import { MENSAJES_PEDIDO_POR_CLIENTE } from './mensajes-ventas';

export class CrearPedidoPorClienteDto
  extends PedidoNuevoDto
  implements SolicitudCrearPedidoPorCliente
{
  @IsPositive({ message: MENSAJES_PEDIDO_POR_CLIENTE.clienteEntero })
  @IsInt({ message: MENSAJES_PEDIDO_POR_CLIENTE.clienteEntero })
  @IsDefined({ message: MENSAJES_PEDIDO_POR_CLIENTE.clienteObligatorio })
  clienteId: number;
}
