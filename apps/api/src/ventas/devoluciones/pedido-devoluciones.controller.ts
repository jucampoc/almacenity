import { Body, Controller, Param, Post } from '@nestjs/common';
import type { DetalleDevolucion } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
import { RegistrarDevolucionDto } from './dto/registrar-devolucion.dto';
import { DevolucionesService } from './devoluciones.service';

@Permiso('devoluciones.gestionar')
@Controller('ventas/pedidos')
export class PedidoDevolucionesController {
  constructor(private readonly servicio: DevolucionesService) {}

  @Post(':numero/devoluciones')
  registrar(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: string | number,
    @Body() solicitud: RegistrarDevolucionDto,
  ): Promise<DetalleDevolucion> {
    return this.servicio.registrar(Number(numero), solicitud);
  }
}
