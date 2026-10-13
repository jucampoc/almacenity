import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Publico } from '../comun/decoradores/publico.decorator';
import { LimitarAltas, LimitarIntentos, LimitePublico } from '../comun/limites/limites';
import type {
  CargaToken,
  RespuestaInicioSesion,
  UsuarioResumen,
  UsuarioSesion,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { RegistroClienteDto } from './dto/registro-cliente.dto';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { ListarUsuariosDto } from './dto/listar-usuarios.dto';
import { RestablecerContrasenaDto } from './dto/restablecer-contrasena.dto';
import { SeguridadService } from './seguridad.service';

@Controller('seguridad')
export class SeguridadController {
  constructor(private readonly servicio: SeguridadService) {}

  @Publico()
  @LimitarIntentos()
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(@Body() solicitud: IniciarSesionDto): Promise<RespuestaInicioSesion> {
    return this.servicio.iniciarSesion(solicitud);
  }

  @Publico()
  @LimitePublico()
  @LimitarIntentos()
  @LimitarAltas()
  @Post('registro')
  registrarCliente(@Body() solicitud: RegistroClienteDto): Promise<RespuestaInicioSesion> {
    return this.servicio.registrarCliente(solicitud);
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
