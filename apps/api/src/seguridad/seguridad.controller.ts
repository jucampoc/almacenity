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
import { Publico } from '../comun/decoradores/publico.decorator';
import { SesionCuenta } from '../comun/decoradores/sesion-cuenta.decorator';
import { SoloSesion } from '../comun/decoradores/solo-sesion.decorator';
import { esEmpresaSuspendida } from '../comun/suspension/empresa-suspendida';
import { LimitarIntentos } from '../comun/limites/limites';
import type { PerfilPropio, ResultadoInicioSesion, UsuarioResumen } from '@almacenity/tipos';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { ActualizarPerfilDto } from './dto/actualizar-perfil.dto';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { CambiarContrasenaDto } from './dto/cambiar-contrasena.dto';
import { IniciarSesionDto } from './dto/iniciar-sesion.dto';
import { ListarUsuariosDto } from './dto/listar-usuarios.dto';
import { CambioContrasenaService } from './cuentas/cambio-contrasena.service';
import { SeguridadService } from './seguridad.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../comun/decoradores/limite-operacion.decorator';

@Controller('seguridad')
export class SeguridadController {
  constructor(
    private readonly servicio: SeguridadService,
    private readonly cambioContrasena: CambioContrasenaService,
  ) {}

  @Publico()
  @LimitarIntentos()
  @UseGuards(EmpresaPublicaGuard)
  @LimiteOperacion('inicio_sesion')
  @IdentificadorLimite('telefono')
  @Post('iniciar-sesion')
  @HttpCode(200)
  iniciarSesion(
    @Body() solicitud: IniciarSesionDto,
    @EmpresaDelHost() empresa: EmpresaPublica,
  ): Promise<ResultadoInicioSesion> {
    return this.servicio.iniciarSesion(solicitud, empresa.id, esEmpresaSuspendida(empresa));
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

  @SesionCuenta()
  @SoloSesion()
  @LimiteOperacion('credenciales_propias')
  @IdentificadorLimite('cuenta')
  @Put('perfil/contrasena')
  @HttpCode(204)
  cambiarContrasena(
    @Body() solicitud: CambiarContrasenaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.cambioContrasena.cambiar(usuario.sub, usuario.empresaId, solicitud);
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

  @Permiso('usuarios.gestionar')
  @Patch('usuarios/:id')
  actualizarUsuario(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarUsuarioDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<UsuarioResumen> {
    return this.servicio.actualizarUsuario(id, solicitud, usuario);
  }
}
