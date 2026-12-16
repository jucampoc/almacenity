import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { ColasCorreo, ResultadoReanudacionCola } from '@almacenity/tipos';
import {
  AuditaSinPermiso,
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { ColaCorreoService } from './cola-correo.service';
import { ReanudarColaDto } from './dto/cola-correo.dto';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

@ControladorPlataforma()
@Controller('plataforma/cola-correo')
export class ColaCorreoController {
  constructor(private readonly colas: ColaCorreoService) {}

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  listar(@Req() solicitud: SolicitudPlataforma): Promise<ColasCorreo> {
    return this.colas.listar(solicitud.sesionPlataforma as SesionPlataformaActual);
  }

  @PermisoPlataforma('plataforma.cola_correo.reanudar')
  @AuditaSinPermiso('reanudacion_cola')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/reanudacion')
  @HttpCode(200)
  reanudar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: ReanudarColaDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoReanudacionCola> {
    return this.colas.reanudar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo.motivo,
    );
  }
}
