import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  PaginaSolicitudesInvitacion,
  RespuestaSolicitudEnviada,
  ResultadoRestablecimiento,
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
import { VALIDAR_ID, VALIDAR_UUID } from '../../comun/validacion/validar-id';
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
  CrearUsuarioConCredencialesDto,
  ListarSolicitudesInvitacionDto,
  RestablecimientoPropioDto,
} from './dto/cuentas.dto';
import { GestionCuentasService, type AlcanceGestion } from './gestion-cuentas.service';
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
  @Post('credenciales')
  @HttpCode(201)
  crearConCredenciales(
    @Body() solicitud: CrearUsuarioConCredencialesDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.crearConCredenciales(solicitud, usuario);
  }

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

@Controller('seguridad/solicitudes-invitacion')
export class SolicitudesInvitacionController {
  constructor(private readonly servicio: GestionCuentasService) {}

  private listar(
    alcance: AlcanceGestion,
    filtro: ListarSolicitudesInvitacionDto,
    usuario: UsuarioAutenticado,
  ): Promise<PaginaSolicitudesInvitacion> {
    return this.servicio.listarSolicitudes(alcance, usuario, filtro.pagina ?? 1);
  }

  @Permiso('usuarios.gestionar')
  @Get('empresa')
  listarDeEmpresa(
    @Query() filtro: ListarSolicitudesInvitacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PaginaSolicitudesInvitacion> {
    return this.listar('empresa', filtro, usuario);
  }

  @Permiso('empleados.gestionar')
  @Get('tienda')
  listarDeTienda(
    @Query() filtro: ListarSolicitudesInvitacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PaginaSolicitudesInvitacion> {
    return this.listar('tienda', filtro, usuario);
  }

  @Permiso('usuarios.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('empresa/:id/reintento')
  @HttpCode(202)
  reintentarDeEmpresa(
    @Param('id', VALIDAR_UUID) id: string,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.reintentar(id, 'empresa', usuario, ipDe(peticion));
  }

  @Permiso('empleados.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('tienda/:id/reintento')
  @HttpCode(202)
  reintentarDeTienda(
    @Param('id', VALIDAR_UUID) id: string,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.reintentar(id, 'tienda', usuario, ipDe(peticion));
  }

  @Permiso('usuarios.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('empresa/:id/anulacion')
  @HttpCode(202)
  anularDeEmpresa(
    @Param('id', VALIDAR_UUID) id: string,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.anular(id, 'empresa', usuario);
  }

  @Permiso('empleados.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('tienda/:id/anulacion')
  @HttpCode(202)
  anularDeTienda(
    @Param('id', VALIDAR_UUID) id: string,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.anular(id, 'tienda', usuario);
  }

  @Permiso('usuarios.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('empresa/:id/correccion')
  @HttpCode(202)
  corregirDeEmpresa(
    @Param('id', VALIDAR_UUID) id: string,
    @Body() solicitud: InvitarUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.corregir(id, solicitud, 'empresa', usuario, ipDe(peticion));
  }

  @Permiso('empleados.gestionar')
  @LimiteOperacion('invitacion')
  @IdentificadorLimite('cuenta')
  @Post('tienda/:id/correccion')
  @HttpCode(202)
  corregirDeTienda(
    @Param('id', VALIDAR_UUID) id: string,
    @Body() solicitud: InvitarEmpleadoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Req() peticion: Request,
  ): Promise<RespuestaSolicitudEnviada> {
    return this.servicio.corregir(
      id,
      { nombre: solicitud.nombre, correo: solicitud.correo, telefono: solicitud.telefono },
      'tienda',
      usuario,
      ipDe(peticion),
    );
  }
}
