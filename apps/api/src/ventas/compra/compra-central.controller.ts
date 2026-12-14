import { Body, Controller, Get, HttpCode, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import type {
  CodigoResultadoEmitido,
  EstadoPerfilCompra,
  RespuestaSolicitudEnviada,
  TraspasoCompraConsumido,
  VarianteCarrito,
} from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { contextoCentralDe } from '../../seguridad/cuentas/central-cuentas.service';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
import { CompraService } from './compra.service';
import {
  ConsumirTraspasoDto,
  PerfilCompraDto,
  ReclamoPerfilDto,
  VariantesCompraDto,
} from './dto/compra.dto';

@Controller('ventas/compra')
export class CompraCentralController {
  constructor(private readonly servicio: CompraService) {}

  @Publico()
  @Post('traspasos/consumir')
  @HttpCode(200)
  consumirTraspaso(
    @Body() solicitud: ConsumirTraspasoDto,
    @Req() peticion: Request,
  ): Promise<TraspasoCompraConsumido> {
    return this.servicio.consumirTraspaso(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @Post('variantes')
  @HttpCode(200)
  variantes(
    @Body() solicitud: VariantesCompraDto,
    @Req() peticion: Request,
  ): Promise<VarianteCarrito[]> {
    return this.servicio.variantes(
      solicitud.codigoEmpresa,
      solicitud.ids,
      contextoCentralDe(peticion),
    );
  }

  @Permiso('mis_pedidos.crear')
  @Get('perfil')
  perfil(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EstadoPerfilCompra> {
    return this.servicio.perfil(usuario);
  }

  @Permiso('mis_pedidos.crear')
  @Put('perfil')
  guardarPerfil(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: PerfilCompraDto,
  ): Promise<EstadoPerfilCompra> {
    return this.servicio.guardarPerfil(usuario, solicitud);
  }

  @Permiso('mis_pedidos.crear')
  @Post('reclamos')
  @HttpCode(202)
  reclamar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: ReclamoPerfilDto,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.reclamar(usuario, solicitud);
  }

  @Permiso('mis_pedidos.ver')
  @Post('pedidos/:numero/resultado')
  @HttpCode(200)
  emitirResultado(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: number,
  ): Promise<CodigoResultadoEmitido> {
    return this.servicio.emitirResultado(usuario, numero);
  }
}
