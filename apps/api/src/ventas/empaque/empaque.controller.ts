import { Controller, Get, Query } from '@nestjs/common';
import type { PaginaPedidosPorEmpacar } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { ListarPedidosPorEmpacarDto } from './dto/listar-pedidos-por-empacar.dto';
import { EmpaqueService } from './empaque.service';

@Permiso('empaque.gestionar')
@Controller('ventas/empaque')
export class EmpaqueController {
  constructor(private readonly servicio: EmpaqueService) {}

  @Get('pedidos')
  listarPorEmpacar(@Query() filtro: ListarPedidosPorEmpacarDto): Promise<PaginaPedidosPorEmpacar> {
    return this.servicio.listarPorEmpacar(filtro);
  }
}
