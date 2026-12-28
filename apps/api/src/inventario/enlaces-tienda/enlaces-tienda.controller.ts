import { Body, Controller, Get, Header, Patch } from '@nestjs/common';
import type { CambioSubdominioPropio, EnlacesTienda } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { CambiarSubdominioPropioDto } from '../dto/cambiar-subdominio-propio.dto';
import { exigirAdministradorDeEmpresa } from './administrador-empresa';
import { EnlacesTiendaService } from './enlaces-tienda.service';

@SoloSesion()
@Controller('inventario/enlaces-tienda')
export class EnlacesTiendaController {
  constructor(private readonly servicio: EnlacesTiendaService) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  async consultar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EnlacesTienda> {
    return this.servicio.consultar(exigirAdministradorDeEmpresa(usuario));
  }

  @Patch('subdominio')
  async cambiarSubdominio(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Body() datos: CambiarSubdominioPropioDto,
  ): Promise<CambioSubdominioPropio> {
    exigirAdministradorDeEmpresa(usuario);
    return this.servicio.cambiarSubdominio(usuario.sub, datos.subdominio);
  }
}
