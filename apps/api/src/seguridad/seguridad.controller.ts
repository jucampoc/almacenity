import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { EmpresaDelHost } from '../comun/empresa-publica/empresa-publica.decorator';
import { EmpresaPublicaGuard } from '../comun/empresa-publica/empresa-publica.guard';
import type { EmpresaPublica } from '../comun/empresa-publica/empresa-publica.repository';
import { FlujoHeredado } from '../comun/decoradores/flujo-heredado.decorator';
import { Publico } from '../comun/decoradores/publico.decorator';
import { SoloSesion } from '../comun/decoradores/solo-sesion.decorator';
import { esEmpresaSuspendida } from '../comun/suspension/empresa-suspendida';
import { LimitarAltas, LimitarIntentos, LimitePublico } from '../comun/limites/limites';
import type {
  PerfilPropio,
  RespuestaInicioSesion,
  ResultadoInicioSesion,
  UsuarioResumen,
} from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { ActualizarPerfilDto } from './dto/actualizar-perfil.dto';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { CambiarContrasenaDto } from './dto/cambiar-contrasena.dto';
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
  @UseGuards(EmpresaPublicaGuard)
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(
    @Body() solicitud: IniciarSesionDto,
    @EmpresaDelHost() empresa: EmpresaPublica,
  ): Promise<ResultadoInicioSesion> {
    return this.servicio.iniciarSesion(solicitud, empresa.id, esEmpresaSuspendida(empresa));
  }

  @Publico()
  @LimitePublico()
  @LimitarIntentos()
  @LimitarAltas()
  @UseGuards(EmpresaPublicaGuard)
  @Post('registro')
  registrarCliente(
    @Body() solicitud: RegistroClienteDto,
    @EmpresaDelHost() empresa: EmpresaPublica,
  ): Promise<RespuestaInicioSesion> {
    return this.servicio.registrarCliente(solicitud, empresa.id, esEmpresaSuspendida(empresa));
  }

  @SoloSesion()
  @Get('perfil')
  obtenerPerfil(@UsuarioActual() usuario: UsuarioAutenticado): Promise<PerfilPropio> {
    return this.servicio.obtenerPerfil(usuario.sub, usuario.empresaId);
  }

  @SoloSesion()
  @Patch('perfil')
  actualizarPerfil(
    @Body() solicitud: ActualizarPerfilDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PerfilPropio> {
    return this.servicio.actualizarPerfil(usuario.sub, usuario.empresaId, solicitud);
  }

  @SoloSesion()
  @Put('perfil/contrasena')
  @HttpCode(204)
  cambiarContrasena(
    @Body() solicitud: CambiarContrasenaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.cambiarContrasena(usuario.sub, solicitud);
  }

  @Permiso('usuarios.gestionar')
  @Get('usuarios')
  listarUsuarios(@Query() filtro: ListarUsuariosDto): Promise<UsuarioResumen[]> {
    return this.servicio.listarUsuarios(filtro);
  }

  @Permiso('usuarios.gestionar')
  @Get('usuarios/:id')
  obtenerUsuario(@Param('id', VALIDAR_ID) id: number): Promise<UsuarioResumen> {
    return this.servicio.obtenerUsuario(id);
  }

  @FlujoHeredado(['D100'], 'entrega 7 de autenticacion-centralizada.md')
  @Permiso('usuarios.gestionar')
  @Post('usuarios')
  crearUsuario(
    @Body() solicitud: CrearUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.crearUsuario(solicitud, usuario);
  }

  @FlujoHeredado(['D117', 'D123', 'D156'], 'entrega 7 de autenticacion-centralizada.md')
  @Permiso('usuarios.gestionar')
  @Patch('usuarios/:id')
  actualizarUsuario(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.actualizarUsuario(id, solicitud, usuario);
  }

  @FlujoHeredado(['D101', 'D156'], 'entrega 7 de autenticacion-centralizada.md')
  @Permiso('usuarios.gestionar')
  @Put('usuarios/:id/contrasena')
  @HttpCode(204)
  restablecerContrasena(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: RestablecerContrasenaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.restablecerContrasena(id, solicitud, usuario);
  }
}
