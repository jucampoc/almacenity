import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import type { PaginaPedidosPorEmpacar, PedidoEmpacado, PedidoPorEmpacar } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
import { MarcarLineaEmpaqueDto } from './dto/marcar-linea-empaque.dto';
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

  @Get('pedidos/:numero')
  obtenerPorEmpacar(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
  ): Promise<PedidoPorEmpacar> {
    return this.servicio.obtenerPorEmpacar(numero);
  }

  @Post('pedidos/:numero/empacar')
  @HttpCode(200)
  empacarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PedidoEmpacado> {
    return this.servicio.empacarPedido(numero, usuario.sub);
  }

  @Put('pedidos/:numero/lineas/:varianteId')
  marcarLinea(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Param('varianteId', VALIDAR_ID) varianteId: number,
    @Body() solicitud: MarcarLineaEmpaqueDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PedidoPorEmpacar> {
    return this.servicio.marcarLinea(numero, varianteId, solicitud, usuario.sub);
  }
}
