import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { PaginaPedidosPorEmpacar, PedidoEmpacado } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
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

  @Post('pedidos/:numero/empacar')
  @HttpCode(200)
  empacarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PedidoEmpacado> {
    return this.servicio.empacarPedido(numero, usuario.sub);
  }
}
