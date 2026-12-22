import { Controller, Get, Header, Req } from '@nestjs/common';
import type { ConsumoAlmacenamientoEmpresa } from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { AlmacenamientoPlataformaService } from './almacenamiento-plataforma.service';

@ControladorPlataforma()
@Controller('plataforma/almacenamiento')
export class AlmacenamientoPlataformaController {
  constructor(private readonly almacenamiento: AlmacenamientoPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  consultar(@Req() solicitud: SolicitudPlataforma): Promise<ConsumoAlmacenamientoEmpresa[]> {
    return this.almacenamiento.consultar(solicitud.sesionPlataforma as SesionPlataformaActual);
  }
}
