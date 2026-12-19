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
  PeriodoPorCobrar,
  ResultadoAnulacionCobro,
  ResultadoAnulacionSaldo,
  ResultadoAnulacionTerminacion,
  ResultadoCobroSuscripcion,
  ResultadoLiquidacionSaldo,
  ResultadoReemplazoSuscripcion,
  ResultadoSaldoSuscripcion,
  ResultadoSuscripcionEmpresa,
  ResultadoTerminacionSuscripcion,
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
import {
  AnularCobroDto,
  ConsultaPeriodoCobroDto,
  RegistrarCobroDto,
} from './dto/cobro-suscripcion.dto';
import {
  RegistrarSuscripcionDto,
  ReemplazarSuscripcionDto,
  TerminarSuscripcionDto,
} from './dto/registrar-suscripcion.dto';
import { AnularSaldoDto, RegistrarSaldoDto } from './dto/saldo-suscripcion.dto';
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
  @Post('suscripcion/terminacion')
  @HttpCode(200)
  terminar(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: TerminarSuscripcionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoTerminacionSuscripcion> {
    return this.suscripciones.terminar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('suscripcion/terminacion/anulacion')
  @HttpCode(200)
  anularTerminacion(
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: TerminarSuscripcionDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoAnulacionTerminacion> {
    return this.suscripciones.anularTerminacion(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('suscripciones/:suscripcionId/saldos')
  @HttpCode(200)
  registrarSaldo(
    @Param('id', ParseIntPipe) id: number,
    @Param('suscripcionId', ParseIntPipe) suscripcionId: number,
    @Body() cuerpo: RegistrarSaldoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoSaldoSuscripcion> {
    return this.suscripciones.registrarSaldo(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      suscripcionId,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('saldos/:saldoId/anulacion')
  @HttpCode(200)
  anularSaldo(
    @Param('id', ParseIntPipe) id: number,
    @Param('saldoId', ParseIntPipe) saldoId: number,
    @Body() cuerpo: AnularSaldoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoAnulacionSaldo> {
    return this.suscripciones.anularSaldo(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      saldoId,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Post('saldos/:saldoId/liquidacion')
  @HttpCode(200)
  liquidarSaldo(
    @Param('id', ParseIntPipe) id: number,
    @Param('saldoId', ParseIntPipe) saldoId: number,
    @Body() cuerpo: AnularSaldoDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<ResultadoLiquidacionSaldo> {
    return this.suscripciones.liquidarSaldo(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      id,
      saldoId,
      cuerpo,
    );
  }

  @PermisoPlataforma('plataforma.empresas.suscripcion')
  @Header('Cache-Control', 'no-store')
  @Get('cobros/periodo')
  periodoPorCobrar(
    @Param('id', ParseIntPipe) id: number,
    @Query() consulta: ConsultaPeriodoCobroDto,
  ): Promise<PeriodoPorCobrar> {
    return this.suscripciones.periodoPorCobrar(id, consulta.fechaPago);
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
