import { Controller, Get, Query } from '@nestjs/common';
import type { PaginaDevoluciones } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { ListarDevolucionesDto } from './dto/listar-devoluciones.dto';
import { DevolucionesService } from './devoluciones.service';

@Permiso('devoluciones.gestionar')
@Controller('ventas/devoluciones')
export class DevolucionesController {
  constructor(private readonly servicio: DevolucionesService) {}

  @Get()
  listar(@Query() filtro: ListarDevolucionesDto): Promise<PaginaDevoluciones> {
    return this.servicio.listar(filtro);
  }
}
