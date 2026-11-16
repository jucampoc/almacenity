import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import type {
  PedidoAsignacion,
  PedidoEntrega,
  TableroDespacho,
  TableroEntregas,
} from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { AsignarEntregaDto } from '../dto/asignar-entrega.dto';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
import { EntregasService } from './entregas.service';

@Permiso('entregas.gestionar')
@Controller('ventas/entregas')
export class EntregasController {
  constructor(private readonly servicio: EntregasService) {}

  @Get()
  listar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<TableroEntregas> {
    return this.servicio.listar(usuario.sub);
  }

  @Get('despacho')
  @Permiso('entregas.asignar')
  despacho(): Promise<TableroDespacho> {
    return this.servicio.despacho();
  }

  @Patch(':numero/asignacion')
  @Permiso('entregas.asignar')
  asignar(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: string | number,
    @Body() solicitud: AsignarEntregaDto,
  ): Promise<PedidoAsignacion> {
    return this.servicio.asignar(Number(numero), solicitud.repartidorId);
  }

  @Post(':numero/entregar')
  @HttpCode(200)
  entregar(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: string | number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PedidoEntrega> {
    return this.servicio.entregar(Number(numero), usuario.sub);
  }

  @Post(':numero/iniciar')
  @HttpCode(200)
  iniciar(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: string | number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PedidoEntrega> {
    return this.servicio.iniciar(Number(numero), usuario.sub);
  }
}
