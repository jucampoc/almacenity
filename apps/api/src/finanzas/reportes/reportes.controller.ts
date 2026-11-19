import { Controller, Get, Query } from '@nestjs/common';
import type {
  ReporteCartera,
  ReporteProductos,
  ReporteUtilidad,
  ReporteVentas,
} from '@almacenity/tipos';
import { Permiso, PermisosTodos } from '../../comun/decoradores/permiso.decorator';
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

  @Get('utilidad')
  @PermisosTodos('reportes.ver', 'costos.ver')
  utilidad(@Query() filtro: ReporteVentasDto): Promise<ReporteUtilidad> {
    return this.servicio.utilidad(filtro);
  }

  @Get('cartera')
  cartera(): Promise<ReporteCartera> {
    return this.servicio.cartera();
  }

  @Get('productos')
  productos(@Query() filtro: ReporteVentasDto): Promise<ReporteProductos> {
    return this.servicio.productos(filtro);
  }
}
