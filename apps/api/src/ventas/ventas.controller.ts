import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  ClienteFiltroPedidos,
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  FacturaEmpleado,
  PaginaMisPedidos,
  PaginaPedidosEmpleado,
  PedidoCliente,
  PedidoConCliente,
  ResumenPedidosPendientes,
} from '@almacenity/tipos';
import { CompraLocalGuard } from '../comun/guards/compra-local.guard';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { LimitarPedidos, LimitarPedidosEmpleado } from '../comun/limites/limites';
import { CrearPedidoClienteDto } from './dto/crear-pedido-cliente.dto';
import { CrearPedidoPorClienteDto } from './dto/crear-pedido-por-cliente.dto';
import { CancelarMiPedidoDto, CancelarPedidoDto } from './dto/cancelar-pedido.dto';
import { EditarPedidoDto } from './dto/editar-pedido.dto';
import { FacturarPedidoDto } from './facturas/dto/facturar-pedido.dto';
import { FacturasService } from './facturas/facturas.service';
import { ListarMisPedidosDto } from './dto/listar-mis-pedidos.dto';
import { ListarPedidosDto } from './dto/listar-pedidos.dto';
import { BuscarClientesPedidosDto } from './dto/buscar-clientes-pedidos.dto';
import { VALIDAR_NUMERO_PEDIDO } from './dto/validar-numero';
import { VentasService } from './ventas.service';

const ESTADO_EXISTENTE = 200;

@Controller('ventas')
export class VentasController {
  constructor(
    private readonly servicio: VentasService,
    private readonly facturas: FacturasService,
  ) {}

  @Permiso('mis_pedidos.crear')
  @LimitarPedidos()
  @UseGuards(CompraLocalGuard)
  @Post('pedidos')
  async crearPedido(
    @Body() solicitud: CrearPedidoClienteDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PedidoCliente> {
    const resultado = await this.servicio.crearPedidoCliente(solicitud, usuario.sub);
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.pedido;
  }

  @Permiso('pedidos.crear_por_cliente')
  @LimitarPedidosEmpleado()
  @Post('pedidos/por-cliente')
  async crearPedidoPorCliente(
    @Body() solicitud: CrearPedidoPorClienteDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<PedidoConCliente> {
    const resultado = await this.servicio.crearPedidoPorCliente(solicitud, usuario.sub);
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.pedido;
  }

  @Permiso('mis_pedidos.ver')
  @Get('mis-pedidos')
  listarMisPedidos(
    @Query() filtro: ListarMisPedidosDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PaginaMisPedidos> {
    return this.servicio.listarMisPedidos(filtro, usuario.sub);
  }

  @Permiso('mis_pedidos.ver')
  @Get('mis-pedidos/:numero')
  obtenerMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.obtenerMiPedido(numero, usuario.sub);
  }

  @Permiso('mis_pedidos.gestionar')
  @Put('mis-pedidos/:numero')
  editarMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: EditarPedidoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.editarMiPedido(numero, solicitud, usuario.sub);
  }

  @Permiso('mis_pedidos.gestionar')
  @Post('mis-pedidos/:numero/cancelar')
  @HttpCode(200)
  cancelarMiPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: CancelarMiPedidoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoCliente> {
    return this.servicio.cancelarMiPedido(numero, solicitud, usuario.sub);
  }

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Get('pedidos')
  listarPedidos(
    @Query() filtro: ListarPedidosDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PaginaPedidosEmpleado> {
    return this.servicio.listarPedidosEmpleado(filtro, usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Get('pedidos/resumen')
  obtenerResumenPedidos(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<ResumenPedidosPendientes> {
    return this.servicio.resumenPedidosEmpleado(usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Get('pedidos/clientes')
  buscarClientesPedidos(
    @Query() filtro: BuscarClientesPedidosDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<ClienteFiltroPedidos[]> {
    return this.servicio.buscarClientesPedidos(filtro, usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Get('pedidos/clientes/:id')
  obtenerClientePedidos(
    @Param('id', VALIDAR_ID) id: string | number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<ClienteFiltroPedidos> {
    return this.servicio.obtenerClientePedidos(Number(id), usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.ver_todos', 'pedidos.ver_propios')
  @Get('pedidos/:numero')
  obtenerPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.obtenerPedidoEmpleado(numero, usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.gestionar_todos', 'pedidos.gestionar_propios')
  @Put('pedidos/:numero')
  editarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: EditarPedidoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.editarPedidoEmpleado(numero, solicitud, usuario.sub, usuario.permisos);
  }

  @Permiso('pedidos.gestionar_todos', 'pedidos.gestionar_propios')
  @Post('pedidos/:numero/cancelar')
  @HttpCode(200)
  cancelarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
    @Body() solicitud: CancelarPedidoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetallePedidoEmpleado> {
    return this.servicio.cancelarPedidoEmpleado(numero, solicitud, usuario.sub, usuario.permisos);
  }

  @Permiso('facturas.emitir')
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
