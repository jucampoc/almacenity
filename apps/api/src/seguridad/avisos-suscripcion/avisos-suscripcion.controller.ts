import { Controller, ForbiddenException, Get, Header } from '@nestjs/common';
import type { RespuestaAvisoSuscripcion } from '@almacenity/tipos';
import { SoloSesion } from '../../comun/decoradores/solo-sesion.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { AvisosSuscripcionRepository } from './avisos-suscripcion.repository';

export const MENSAJE_AVISO_SOLO_ADMINISTRADOR =
  'Solo el Administrador de la empresa consulta los avisos de la suscripción.';

@SoloSesion()
@Controller('seguridad/aviso-suscripcion')
export class AvisosSuscripcionController {
  constructor(private readonly avisos: AvisosSuscripcionRepository) {}

  @Header('Cache-Control', 'no-store')
  @Get()
  async consultar(
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaAvisoSuscripcion> {
    if (usuario.clase !== 'dueno') {
      throw new ForbiddenException(MENSAJE_AVISO_SOLO_ADMINISTRADOR);
    }
    return { aviso: await this.avisos.delPanel() };
  }
}
