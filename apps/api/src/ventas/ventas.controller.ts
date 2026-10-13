import { Body, Controller, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { CargaToken, PedidoCliente } from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { LimitarPedidos } from '../comun/limites/limites';
import { CrearPedidoClienteDto } from './dto/crear-pedido-cliente.dto';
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
}
