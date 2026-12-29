import { Body, Controller, Get, Header, HttpCode, Param, Post, Put } from '@nestjs/common';
import type { ConfiguracionMayorista, PrecioMayoristaProducto } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { GuardarMayoristaDto, GuardarPrecioMayoristaDto } from '../dto/guardar-mayorista.dto';
import { exigirAdministradorDeEmpresa } from '../enlaces-tienda/administrador-empresa';
import { MayoristaService } from './mayorista.service';

@SoloSesion()
@Controller('inventario/catalogo-mayorista')
export class MayoristaController {
  constructor(private readonly servicio: MayoristaService) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  async consultar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<ConfiguracionMayorista> {
    return this.servicio.consultar(exigirAdministradorDeEmpresa(usuario));
  }

  @Put()
  async guardar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() datos: GuardarMayoristaDto,
  ): Promise<ConfiguracionMayorista> {
    return this.servicio.guardar(exigirAdministradorDeEmpresa(usuario), datos);
  }

  @Post('enlace')
  @HttpCode(200)
  async renovarEnlace(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<ConfiguracionMayorista> {
    return this.servicio.renovarEnlace(exigirAdministradorDeEmpresa(usuario));
  }

  @Header('Cache-Control', 'no-store')
  @Get('productos/:id')
  async consultarPrecio(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', VALIDAR_ID) id: number,
  ): Promise<PrecioMayoristaProducto> {
    return this.servicio.precioDeProducto(exigirAdministradorDeEmpresa(usuario), id);
  }

  @Put('productos/:id')
  async guardarPrecio(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Param('id', VALIDAR_ID) id: number,
    @Body() datos: GuardarPrecioMayoristaDto,
  ): Promise<PrecioMayoristaProducto> {
    return this.servicio.guardarPrecio(
      exigirAdministradorDeEmpresa(usuario),
      id,
      datos.precioMayorista,
    );
  }
}
