import { Body, Controller, HttpCode, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import type { ResultadoReenvioAviso } from '@almacenity/tipos';
import {
  AuditaReenvioSinPermiso,
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { AvisosPlataformaService } from './avisos-plataforma.service';
import { ReenviarAvisoDto } from './dto/avisos-vinculo.dto';

@ControladorPlataforma()
@Controller('plataforma/avisos-vinculo')
export class AvisosPlataformaController {
  constructor(private readonly avisos: AvisosPlataformaService) {}

  @PermisoPlataforma('plataforma.avisos_vinculo.reenviar')
  @AuditaReenvioSinPermiso()
  @Post(':id/reenvio')
  @HttpCode(200)
  reenviar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: ReenviarAvisoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoReenvioAviso> {
    return this.avisos.reenviar(solicitud.sesionPlataforma as SesionPlataformaActual, id, cuerpo);
  }
}
