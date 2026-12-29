import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Ip,
  Param,
  Post,
  Put,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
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
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import type {
  SolicitudAutenticada,
  UsuarioAutenticado,
} from '../../comun/tipos/solicitud-autenticada';
import { contextoCentralDe } from '../../seguridad/cuentas/central-cuentas.service';
import { peticionMfaDe } from '../../seguridad/mfa/contexto-mfa.service';
import { reautenticacionDe } from '../../seguridad/mfa/dto/mfa.dto';
import type { SesionMfaActual } from '../../seguridad/mfa/gestion-mfa.service';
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
  RetirarSeparacionDto,
  SeparacionPerfilDto,
  VariantesCompraDto,
} from './dto/compra.dto';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

function actualDe(peticion: SolicitudAutenticada): SesionMfaActual {
  if (!peticion.usuario) {
    throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
  }
  return {
    usuario: peticion.usuario,
    sesionCuenta: peticion.sesionCuenta,
    peticion: peticionMfaDe(peticion),
  };
}

function credencialesDe(solicitud: RetirarSeparacionDto) {
  return {
    contrasena: solicitud.contrasena,
    reautenticacion: solicitud.reautenticacion
      ? reautenticacionDe(solicitud.reautenticacion)
      : undefined,
  };
}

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
      solicitud.codigoMayorista,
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
  estadoSeparacion(@Req() peticion: SolicitudAutenticada): Promise<EstadoSeparacionPerfil> {
    return this.separacion.estado(actualDe(peticion));
  }

  @Permiso('mis_pedidos.ver')
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
  @Post('perfil/separacion')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  solicitarSeparacion(
    @Body() solicitud: SeparacionPerfilDto,
    @Req() peticion: SolicitudAutenticada,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.separacion.solicitar(actualDe(peticion), credencialesDe(solicitud));
  }

  @Permiso('mis_pedidos.ver')
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
  @Post('perfil/separacion/retirar')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  retirarSeparacion(
    @Body() solicitud: RetirarSeparacionDto,
    @Req() peticion: SolicitudAutenticada,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.separacion.retirar(actualDe(peticion), credencialesDe(solicitud));
  }

  @Permiso('mis_pedidos.ver')
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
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
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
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
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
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
  @LimiteOperacion('reclamo_perfil')
  @IdentificadorLimite('cuenta')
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
