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
  CorreccionVinculo,
  PaginaCorreccionesVinculo,
  ResultadoCorreccionVinculo,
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
  ProponerCorreccionDto,
} from './dto/correcciones-vinculo.dto';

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
  @Get(':id')
  detalle(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<CorreccionVinculo> {
    return this.correcciones.detalle(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.reclamos.revisar')
  @Post()
  @HttpCode(200)
  proponer(
    @Body() cuerpo: ProponerCorreccionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCorreccionVinculo> {
    return this.correcciones.proponer(sesionDe(solicitud), cuerpo);
  }

  @PermisoPlataforma('plataforma.reclamos.aprobar')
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
