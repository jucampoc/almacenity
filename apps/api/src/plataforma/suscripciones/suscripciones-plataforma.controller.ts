import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import type {
  ResultadoAnulacionCobro,
  ResultadoCobroSuscripcion,
  ResultadoReemplazoSuscripcion,
  ResultadoSuscripcionEmpresa,
  SuscripcionHistorial,
} from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { AnularCobroDto, RegistrarCobroDto } from './dto/cobro-suscripcion.dto';
import { RegistrarSuscripcionDto, ReemplazarSuscripcionDto } from './dto/registrar-suscripcion.dto';
import { SuscripcionesPlataformaService } from './suscripciones-plataforma.service';

@ControladorPlataforma()
@Controller('plataforma/empresas/:id')
export class SuscripcionesPlataformaController {
  constructor(private readonly suscripciones: SuscripcionesPlataformaService) {}

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Header('Cache-Control', 'no-store')
  @Get('suscripciones')
  historial(@Param('id', ParseIntPipe) id: number): Promise<SuscripcionHistorial[]> {
    return this.suscripciones.historial(id);
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('suscripcion')
  @HttpCode(200)
  registrar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: RegistrarSuscripcionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoSuscripcionEmpresa> {
    return this.suscripciones.registrar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('suscripcion/reemplazo')
  @HttpCode(200)
  reemplazar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: ReemplazarSuscripcionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoReemplazoSuscripcion> {
    return this.suscripciones.reemplazar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('cobros')
  @HttpCode(200)
  registrarCobro(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: RegistrarCobroDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoCobroSuscripcion> {
    return this.suscripciones.registrarCobro(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('cobros/:cobroId/anulacion')
  @HttpCode(200)
  anularCobro(
    @Param('id', ParseIntPipe) id: number,
    @Param('cobroId', ParseIntPipe) cobroId: number,
    @Body() cuerpo: AnularCobroDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoAnulacionCobro> {
    return this.suscripciones.anularCobro(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cobroId,
      cuerpo,
    );
  }
}
