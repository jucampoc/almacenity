import { Controller, Get, Query } from '@nestjs/common';
import type { ReporteVentas } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { ReporteVentasDto } from './dto/reporte-ventas.dto';
import { ReportesService } from './reportes.service';

@Permiso('reportes.ver')
@Controller('reportes')
export class ReportesController {
  constructor(private readonly servicio: ReportesService) {}

  @Get('ventas')
  ventas(@Query() filtro: ReporteVentasDto): Promise<ReporteVentas> {
    return this.servicio.ventas(filtro);
  }
}
