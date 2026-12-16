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
import type {
  PaginaAvisosEnRevision,
  ResultadoCierreRegistrado,
  ResultadoReenvioAviso,
} from '@almacenity/tipos';
import {
  AuditaSinPermiso,
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { AvisosPlataformaService } from './avisos-plataforma.service';
import { CerrarAvisoDto, ListarRevisionDto, ReenviarAvisoDto } from './dto/avisos-vinculo.dto';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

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
  @AuditaSinPermiso('reenvio_aviso')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/reenvio')
  @HttpCode(200)
  reenviar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: ReenviarAvisoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoReenvioAviso> {
    return this.avisos.reenviar(solicitud.sesionPlataforma as SesionPlataformaActual, id, cuerpo);
  }

  @PermisoPlataforma('plataforma.avisos_vinculo.cerrar')
  @AuditaSinPermiso('cierre_aviso')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/cierre')
  @HttpCode(200)
  cerrar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: CerrarAvisoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCierreRegistrado> {
    return this.avisos.cerrar(solicitud.sesionPlataforma as SesionPlataformaActual, id, cuerpo);
  }
}
