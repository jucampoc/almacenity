import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { Publico } from '../comun/decoradores/publico.decorator';
import type {
  CargaToken,
  RespuestaInicioSesion,
  UsuarioResumen,
  UsuarioSesion,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { ListarUsuariosDto } from './dto/listar-usuarios.dto';
import { RestablecerContrasenaDto } from './dto/restablecer-contrasena.dto';
import { SeguridadService } from './seguridad.service';

const VALIDAR_ID = new ParseIntPipe({
  exceptionFactory: function () {
    return new BadRequestException(['El id debe ser un número entero']);
  },
});

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}

  @Publico()
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(@Body() solicitud: IniciarSesionDto): Promise<RespuestaInicioSesion> {
    return this.servicio.iniciarSesion(solicitud);
  }

  @Get('perfil')
  obtenerPerfil(@UsuarioActual() usuario: CargaToken): Promise<UsuarioSesion> {
    return this.servicio.obtenerPerfil(usuario.sub);
  }

  @Roles('dueno')
  @Get('usuarios')
  listarUsuarios(@Query() filtro: ListarUsuariosDto): Promise<UsuarioResumen[]> {
    return this.servicio.listarUsuarios(filtro);
  }

  @Roles('dueno')
  @Get('usuarios/:id')
  obtenerUsuario(@Param('id', VALIDAR_ID) id: number): Promise<UsuarioResumen> {
    return this.servicio.obtenerUsuario(id);
  }

  @Roles('dueno')
  @Post('usuarios')
  crearUsuario(@Body() solicitud: CrearUsuarioDto): Promise<UsuarioResumen> {
    return this.servicio.crearUsuario(solicitud);
  }

  @Roles('dueno')
  @Patch('usuarios/:id')
  actualizarUsuario(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarUsuarioDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<UsuarioResumen> {
    return this.servicio.actualizarUsuario(id, solicitud, usuario);
  }

  @Roles('dueno')
  @Put('usuarios/:id/contrasena')
  @HttpCode(204)
  restablecerContrasena(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: RestablecerContrasenaDto,
  ): Promise<void> {
    return this.servicio.restablecerContrasena(id, solicitud);
  }
}
