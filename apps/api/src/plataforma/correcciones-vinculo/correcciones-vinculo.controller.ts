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
  DetalleCorreccionVinculo,
  PaginaCorreccionesVinculo,
  PaginaSolicitudesSeparacion,
  ResultadoCorreccionVinculo,
  SolicitudSeparacionSoporte,
} from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { CorreccionesVinculoService } from './correcciones-vinculo.service';
import {
  AprobarCorreccionDto,
  ListarCorreccionesDto,
  ListarSolicitudesDto,
  RevincularPerfilDto,
  SepararVinculoDto,
} from './dto/correcciones-vinculo.dto';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@Controller('plataforma/correcciones-vinculo')
export class CorreccionesVinculoController {
  constructor(private readonly correcciones: CorreccionesVinculoService) {}

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  listar(
    @Query() filtro: ListarCorreccionesDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaCorreccionesVinculo> {
    return this.correcciones.listar(sesionDe(solicitud), filtro);
  }

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get('solicitudes')
  solicitudes(
    @Query() filtro: ListarSolicitudesDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaSolicitudesSeparacion> {
    return this.correcciones.solicitudes(sesionDe(solicitud), filtro);
  }

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get('solicitudes/:id')
  solicitud(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<SolicitudSeparacionSoporte> {
    return this.correcciones.solicitud(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get(':id')
  detalle(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<DetalleCorreccionVinculo> {
    return this.correcciones.detalle(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.reclamos.revisar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('separaciones')
  @HttpCode(200)
  separar(
    @Body() cuerpo: SepararVinculoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCorreccionVinculo> {
    return this.correcciones.separar(sesionDe(solicitud), cuerpo);
  }

  @PermisoPlataforma('plataforma.reclamos.revisar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post('revinculaciones')
  @HttpCode(200)
  revincular(
    @Body() cuerpo: RevincularPerfilDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCorreccionVinculo> {
    return this.correcciones.revincular(sesionDe(solicitud), cuerpo);
  }

  @PermisoPlataforma('plataforma.reclamos.aprobar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/aprobacion')
  @HttpCode(200)
  aprobar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: AprobarCorreccionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCorreccionVinculo> {
    return this.correcciones.aprobar(sesionDe(solicitud), id, cuerpo);
  }
}
