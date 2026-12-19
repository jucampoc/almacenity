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
  DetalleRecuperacion,
  PaginaRecuperaciones,
  ResultadoDecisionRecuperacion,
} from '@almacenity/tipos';
import {
  IdentificadorLimite,
  LimiteOperacion,
} from '../../comun/decoradores/limite-operacion.decorator';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import {
  AprobarRecuperacionDto,
  ListarRecuperacionesDto,
  RevisarRecuperacionDto,
} from './dto/recuperaciones.dto';
import { RecuperacionesPlataformaService } from './recuperaciones-plataforma.service';

function sesionDe(solicitud: SolicitudPlataforma): SesionPlataformaActual {
  return solicitud.sesionPlataforma as SesionPlataformaActual;
}

@ControladorPlataforma()
@Controller('plataforma/recuperaciones')
export class RecuperacionesPlataformaController {
  constructor(private readonly recuperaciones: RecuperacionesPlataformaService) {}

  @PermisoPlataforma('plataforma.recuperaciones.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  listar(
    @Query() filtro: ListarRecuperacionesDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<PaginaRecuperaciones> {
    return this.recuperaciones.listar(
      sesionDe(solicitud),
      filtro.estado ?? null,
      filtro.pagina ?? 1,
    );
  }

  @PermisoPlataforma('plataforma.recuperaciones.ver')
  @Header('Cache-Control', 'no-store')
  @Get(':id')
  detalle(
    @Param('id', ParseIntPipe) id: number,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<DetalleRecuperacion> {
    return this.recuperaciones.detalle(sesionDe(solicitud), id);
  }

  @PermisoPlataforma('plataforma.recuperaciones.revisar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/revision')
  @HttpCode(200)
  revisar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: RevisarRecuperacionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoDecisionRecuperacion> {
    return this.recuperaciones.revisar(sesionDe(solicitud), id, cuerpo);
  }

  @PermisoPlataforma('plataforma.recuperaciones.aprobar')
  @LimiteOperacion('soporte')
  @IdentificadorLimite('operador')
  @Post(':id/aprobacion')
  @HttpCode(200)
  aprobar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: AprobarRecuperacionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoDecisionRecuperacion> {
    return this.recuperaciones.aprobar(sesionDe(solicitud), id, cuerpo);
  }
}
