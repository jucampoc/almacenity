import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type {
  CargaToken,
  DetallePedidoCliente,
  PaginaMisPedidos,
  PedidoCliente,
  PedidoConCliente,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { LimitarPedidos, LimitarPedidosEmpleado } from '../comun/limites/limites';
import { CrearPedidoClienteDto } from './dto/crear-pedido-cliente.dto';
import { CrearPedidoPorClienteDto } from './dto/crear-pedido-por-cliente.dto';
import { ListarMisPedidosDto } from './dto/listar-mis-pedidos.dto';
import { VALIDAR_NUMERO_PEDIDO } from './dto/validar-numero';
import { VentasService } from './ventas.service';

const ESTADO_EXISTENTE = 200;

@Controller('ventas')
export class VentasController {
  constructor(private readonly servicio: VentasService) {}

  @Roles('cliente')
  @LimitarPedidos()
  @Post('pedidos')
  async crearPedido(
    @Body() solicitud: CrearPedidoClienteDto,
    @UsuarioActual() usuario: CargaToken,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PedidoCliente> {
    const resultado = await this.servicio.crearPedidoCliente(solicitud, usuario.sub);
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.pedido;
  }

  @Roles('distribuidor', 'encargada')
  @LimitarPedidosEmpleado()
  @Post('pedidos/por-cliente')
  async crearPedidoPorCliente(
    @Body() solicitud: CrearPedidoPorClienteDto,
    @UsuarioActual() usuario: CargaToken,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PedidoConCliente> {
    const resultado = await this.servicio.crearPedidoPorCliente(solicitud, usuario.sub);
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.pedido;
  }

  @Roles('cliente')
  @Get('mis-pedidos')
  listarMisPedidos(
    @Query() filtro: ListarMisPedidosDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<PaginaMisPedidos> {
    return this.servicio.listarMisPedidos(filtro, usuario.sub);
  }

  @Roles('cliente')
  @Get('mis-pedidos/:numero')
  obtenerMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.obtenerMiPedido(numero, usuario.sub);
  }
}
