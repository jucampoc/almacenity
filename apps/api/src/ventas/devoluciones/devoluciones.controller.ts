import { Controller, Get, Param, Query } from '@nestjs/common';
import type { DetalleDevolucion, PaginaDevoluciones } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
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

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: string | number): Promise<DetalleDevolucion> {
    return this.servicio.obtener(Number(id));
  }
}
