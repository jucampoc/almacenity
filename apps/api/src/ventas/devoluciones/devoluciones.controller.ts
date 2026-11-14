import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type { DetalleDevolucion, PaginaDevoluciones } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ListarDevolucionesDto } from './dto/listar-devoluciones.dto';
import { ResolverDevolucionDto } from './dto/resolver-devolucion.dto';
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

  @Post(':id/resolver')
  @HttpCode(200)
  resolver(
    @Param('id', VALIDAR_ID) id: string | number,
    @Body() solicitud: ResolverDevolucionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetalleDevolucion> {
    return this.servicio.resolver(Number(id), solicitud, usuario.sub);
  }
}
