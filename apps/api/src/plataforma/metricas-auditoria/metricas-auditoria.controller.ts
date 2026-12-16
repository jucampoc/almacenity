import { Controller, Get, Header, Query, Req } from '@nestjs/common';
import type { MetricasAuditoriaSoporte } from '@almacenity/tipos';
import {
  ControladorPlataforma,
  PermisoPlataforma,
} from '../../comun/decoradores/plataforma.decorator';
import type {
  SesionPlataformaActual,
  SolicitudPlataforma,
} from '../autenticacion/solicitud-plataforma';
import { ConsultarMetricasDto, DIAS_METRICAS } from './dto/metricas-auditoria.dto';
import { MetricasAuditoriaService } from './metricas-auditoria.service';

@ControladorPlataforma()
@Controller('plataforma/metricas-auditoria')
export class MetricasAuditoriaController {
  constructor(private readonly metricas: MetricasAuditoriaService) {}

  @PermisoPlataforma('plataforma.reclamos.ver')
  @Header('Cache-Control', 'no-store')
  @Get()
  consultar(
    @Query() filtro: ConsultarMetricasDto,
    @Req() solicitud: SolicitudPlataforma,
  ): Promise<MetricasAuditoriaSoporte> {
    return this.metricas.consultar(
      solicitud.sesionPlataforma as SesionPlataformaActual,
      filtro.dias ?? DIAS_METRICAS,
    );
  }
}
