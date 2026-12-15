import { Body, Controller, Get, HttpCode, Ip, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import type {
  CodigoResultadoEmitido,
  EstadoPerfilCompra,
  EstadoSeparacionPerfil,
  RespuestaSolicitudEnviada,
  ResultadoReclamoPerfil,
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
import { ReclamosService } from './reclamos.service';
import { SeparacionService } from './separacion.service';
import {
  ConfirmarReclamoDto,
  ConfirmarSeparacionDto,
  ConsumirTraspasoDto,
  PerfilCompraDto,
  ReclamoPerfilDto,
  ReclamoPorCorreoDto,
  SeparacionPerfilDto,
  VariantesCompraDto,
} from './dto/compra.dto';

@Controller('ventas/compra')
export class CompraCentralController {
  constructor(
    private readonly servicio: CompraService,
    private readonly reclamos: ReclamosService,
    private readonly separacion: SeparacionService,
  ) {}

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

  @Permiso('mis_pedidos.ver')
  @Get('perfil/separacion')
  estadoSeparacion(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EstadoSeparacionPerfil> {
    return this.separacion.estado(usuario);
  }

  @Permiso('mis_pedidos.ver')
  @Post('perfil/separacion')
  @HttpCode(202)
  solicitarSeparacion(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: SeparacionPerfilDto,
    @Ip() ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.separacion.solicitar(usuario, solicitud, ip);
  }

  @Permiso('mis_pedidos.ver')
  @Post('perfil/separacion/confirmar')
  @HttpCode(200)
  confirmarSeparacion(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: ConfirmarSeparacionDto,
    @Ip() ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.separacion.confirmar(usuario, solicitud, ip);
  }

  @Permiso('mis_pedidos.crear')
  @Post('reclamos')
  @HttpCode(202)
  reclamar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: ReclamoPerfilDto,
    @Ip() ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.reclamos.porTelefono(usuario, solicitud, ip);
  }

  @Permiso('mis_pedidos.crear')
  @Post('reclamos/correo')
  @HttpCode(202)
  reclamarPorCorreo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: ReclamoPorCorreoDto,
    @Ip() ip: string,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.reclamos.porCorreo(usuario, solicitud, ip);
  }

  @Permiso('mis_pedidos.crear')
  @Post('reclamos/correo/confirmar')
  @HttpCode(200)
  confirmarReclamo(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() solicitud: ConfirmarReclamoDto,
    @Ip() ip: string,
  ): Promise<ResultadoReclamoPerfil> {
    return this.reclamos.confirmar(usuario, solicitud, ip);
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
