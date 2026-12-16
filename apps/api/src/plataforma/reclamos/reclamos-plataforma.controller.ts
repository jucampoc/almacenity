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
  DetalleCasoReclamo,
  PaginaCasosReclamo,
  PaginaRechazosTelefono,
  ResultadoCasoReclamo,
} from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import {
  AprobarReclamoDto,
  ListarCasosDto,
  ListarRechazosDto,
  RevisarReclamoDto,
} from './dto/reclamos.dto';
import { ReclamosPlataformaService } from './reclamos-plataforma.service';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@Controller('plataforma')
export class ReclamosPlataformaController {
  constructor(private readonly reclamos: ReclamosPlataformaService) {}

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get('reclamos')
  listar(
    @Query() filtro: ListarCasosDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaCasosReclamo> {
    return this.reclamos.listar(sesionDe(solicitud), filtro.estado ?? null, filtro.pagina ?? 1);
  }

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get('reclamos/:id')
  detalle(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<DetalleCasoReclamo> {
    return this.reclamos.detalle(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.reclamos.revisar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('reclamos/:id/revision')
  @HttpCode(200)
  revisar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: RevisarReclamoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCasoReclamo> {
    return this.reclamos.revisar(sesionDe(solicitud), id, cuerpo);
  }

  @PermisoPlataforma('plataforma.reclamos.aprobar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('reclamos/:id/aprobacion')
  @HttpCode(200)
  aprobar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: AprobarReclamoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCasoReclamo> {
    return this.reclamos.aprobar(sesionDe(solicitud), id, cuerpo);
  }

  @PermisoPlataforma('plataforma.rechazos_telefono.ver')
  @Header('Cache-Control', 'no-store')
  @Get('rechazos-telefono')
  rechazos(
    @Query() filtro: ListarRechazosDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaRechazosTelefono> {
    return this.reclamos.rechazos(sesionDe(solicitud), filtro.empresaId, filtro.pagina ?? 1);
  }
}
