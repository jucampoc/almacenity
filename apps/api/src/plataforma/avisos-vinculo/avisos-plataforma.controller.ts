import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { PaginaAvisosEnRevision, ResultadoReenvioAviso } from '@almacenity/tipos';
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
import { ListarRevisionDto, ReenviarAvisoDto } from './dto/avisos-vinculo.dto';

@ControladorPlataforma()
@Controller('plataforma/avisos-vinculo')
export class AvisosPlataformaController {
  constructor(private readonly avisos: AvisosPlataformaService) {}

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get('en-revision')
  enRevision(
    @Query() filtro: ListarRevisionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaAvisosEnRevision> {
    return this.avisos.enRevision(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      filtro.motivo ?? null,
      filtro.pagina ?? 1,
    );
  }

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
