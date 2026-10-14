import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type {
  CargaToken,
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PaginaMisPedidos,
  PedidoCliente,
  PedidoConCliente,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { LimitarPedidos, LimitarPedidosEmpleado } from '../comun/limites/limites';
import { CrearPedidoClienteDto } from './dto/crear-pedido-cliente.dto';
import { CrearPedidoPorClienteDto } from './dto/crear-pedido-por-cliente.dto';
import { CancelarMiPedidoDto, CancelarPedidoDto } from './dto/cancelar-pedido.dto';
import { EditarPedidoDto } from './dto/editar-pedido.dto';
import { FacturarPedidoDto } from './facturas/dto/facturar-pedido.dto';
import { FacturasService } from './facturas/facturas.service';
import { ListarMisPedidosDto } from './dto/listar-mis-pedidos.dto';
import { VALIDAR_NUMERO_PEDIDO } from './dto/validar-numero';
import { VentasService } from './ventas.service';

const ESTADO_EXISTENTE = 200;

@Controller('ventas')
export class VentasController {
  constructor(
    private readonly servicio: VentasService,
    private readonly facturas: FacturasService,
  ) {}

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

  @Roles('cliente')
  @Put('mis-pedidos/:numero')
  editarMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: EditarPedidoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.editarMiPedido(numero, solicitud, usuario.sub);
  }

  @Roles('cliente')
  @Post('mis-pedidos/:numero/cancelar')
  @HttpCode(200)
  cancelarMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: CancelarMiPedidoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.cancelarMiPedido(numero, solicitud, usuario.sub);
  }

  @Roles('distribuidor', 'encargada')
  @Get('pedidos/:numero')
  obtenerPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.obtenerPedidoEmpleado(numero, usuario.sub, usuario.rol);
  }

  @Roles('distribuidor', 'encargada')
  @Put('pedidos/:numero')
  editarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: EditarPedidoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.editarPedidoEmpleado(numero, solicitud, usuario.sub, usuario.rol);
  }

  @Roles('distribuidor', 'encargada')
  @Post('pedidos/:numero/cancelar')
  @HttpCode(200)
  cancelarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: CancelarPedidoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.cancelarPedidoEmpleado(numero, solicitud, usuario.sub, usuario.rol);
  }

  @Roles('encargada')
  @Post('pedidos/:numero/facturar')
  async facturarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: FacturarPedidoDto,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<FacturaEmpleado> {
    const resultado = await this.facturas.facturarPedido(numero, solicitud);
    if (!resultado.creada) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.factura;
  }
}
