import { Controller, ForbiddenException, Get, Header } from '@nestjs/common';
import type { EnlacesTienda } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { EnlacesTiendaService } from './enlaces-tienda.service';

export const MENSAJE_ENLACES_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa consulta los enlaces de la tienda.';

@SoloSesion()
@Controller('inventario/enlaces-tienda')
export class EnlacesTiendaController {
  constructor(private readonly servicio: EnlacesTiendaService) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  async consultar(@UsuarioActual() usuario: UsuarioAutenticado): Promise<EnlacesTienda> {
    if (usuario.clase !== 'dueno') {
      throw new ForbiddenException(MENSAJE_ENLACES_SOLO_ADMINISTRADOR);
    }
    return this.servicio.consultar(usuario.empresaId);
  }
}
