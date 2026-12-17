import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  RespuestaSolicitudEnviada,
  ResultadoRestablecimiento,
  UsuarioResumen,
} from '@almacenity/tipos';
import { MENSAJE_SESION_INVALIDA } from '../../comun/mensajes';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { Publico } from '../../comun/decoradores/publico.decorator';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type {
  SolicitudAutenticada,
  UsuarioAutenticado,
} from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { peticionMfaDe } from '../mfa/contexto-mfa.service';
import { reautenticacionDe } from '../mfa/dto/mfa.dto';
import { CambioCorreoService } from './cambio-correo.service';
import { contextoCentralDe } from './central-cuentas.service';
import {
  CambioCorreoDto,
  CompletarRestablecimientoDto,
  EnlaceCuentaDto,
  InvitarEmpleadoDto,
  InvitarUsuarioDto,
  ReenviarInvitacionDto,
  RestablecimientoPropioDto,
} from './dto/cuentas.dto';
import { GestionCuentasService } from './gestion-cuentas.service';
import { RestablecimientoService } from './restablecimiento.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

function ipDe(peticion: Request): string {
  return peticion.ip ?? '';
}

@LimiteOperacion('restablecimiento')
@Controller('seguridad/restablecimiento')
export class RestablecimientoController {
  constructor(private readonly servicio: RestablecimientoService) {}

  @Publico()
  @IdentificadorLimite('correo_empresa')
  @Post()
  @HttpCode(202)
  solicitar(
    @Body() solicitud: RestablecimientoPropioDto,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.solicitar(solicitud, contextoCentralDe(peticion));
  }

  @Publico()
  @Post('completar')
  @HttpCode(200)
  completar(
    @Body() solicitud: CompletarRestablecimientoDto,
    @Req() peticion: Request,
  ): Promise<ResultadoRestablecimiento> {
    return this.servicio.completar(solicitud, contextoCentralDe(peticion));
  }
}

@Controller('seguridad')
export class CorreoAccesoController {
  constructor(private readonly servicio: CambioCorreoService) {}

  @SoloSesion()
  @LimiteOperacion('credenciales_propias')
  @IdentificadorLimite('cuenta')
  @Post('perfil/correo')
  @HttpCode(202)
  solicitar(
    @Body() solicitud: CambioCorreoDto,
    @Req() peticion: SolicitudAutenticada,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaSolicitudEnviada> {
    if (!peticion.usuario) {
      throw new UnauthorizedException(MENSAJE_SESION_INVALIDA);
    }
    respuesta.setHeader('Cache-Control', 'no-store');
    return this.servicio.solicitar(
      {
        usuario: peticion.usuario,
        sesionCuenta: peticion.sesionCuenta,
        peticion: peticionMfaDe(peticion),
      },
      {
        correoNuevo: solicitud.correoNuevo,
        contrasena: solicitud.contrasena,
        reautenticacion: solicitud.reautenticacion
          ? reautenticacionDe(solicitud.reautenticacion)
          : undefined,
      },
    );
  }

  @Publico()
  @LimiteOperacion('credenciales_propias')
  @Post('correo-acceso/confirmar')
  @HttpCode(200)
  confirmar(
    @Body() solicitud: EnlaceCuentaDto,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.confirmar(solicitud, contextoCentralDe(peticion));
  }
}

@Permiso('usuarios.gestionar')
@Controller('seguridad/usuarios')
export class UsuariosCuentasController {
  constructor(private readonly servicio: GestionCuentasService) {}

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('invitaciones')
  @HttpCode(202)
  invitar(
    @Body() solicitud: InvitarUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.invitar(solicitud, 'empresa', usuario, ipDe(peticion));
  }

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post(':id/invitacion')
  @HttpCode(202)
  reenviar(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ReenviarInvitacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.reenviar(id, solicitud.correo, 'empresa', usuario, ipDe(peticion));
  }

  @Post(':id/invitacion/revocar')
  @HttpCode(200)
  revocar(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.revocar(id, 'empresa', usuario);
  }

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post(':id/restablecimiento')
  @HttpCode(202)
  restablecer(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.restablecer(id, 'empresa', usuario, ipDe(peticion));
  }
}

@Permiso('empleados.gestionar')
@Controller('seguridad/empleados')
export class EmpleadosCuentasController {
  constructor(private readonly servicio: GestionCuentasService) {}

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('invitaciones')
  @HttpCode(202)
  invitar(
    @Body() solicitud: InvitarEmpleadoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.invitar(
      { nombre: solicitud.nombre, correo: solicitud.correo, telefono: solicitud.telefono },
      'tienda',
      usuario,
      ipDe(peticion),
    );
  }

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post(':id/invitacion')
  @HttpCode(202)
  reenviar(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ReenviarInvitacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.reenviar(id, solicitud.correo, 'tienda', usuario, ipDe(peticion));
  }

  @Post(':id/invitacion/revocar')
  @HttpCode(200)
  revocar(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.revocar(id, 'tienda', usuario);
  }

  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post(':id/restablecimiento')
  @HttpCode(202)
  restablecer(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.restablecer(id, 'tienda', usuario, ipDe(peticion));
  }
}
