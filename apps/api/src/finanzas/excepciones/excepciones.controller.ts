import { Body, Controller, Get, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { DetalleExcepcionPago, PaginaExcepcionesPago } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { AccionExcepcionPagoDto } from './dto/accion-excepcion-pago.dto';
import { ListarExcepcionesPagoDto } from './dto/listar-excepciones-pago.dto';
import { ExcepcionesService } from './excepciones.service';

const ESTADO_EXISTENTE = 200;

@Permiso('pagos.resolver_anulados')
@Controller('finanzas/excepciones-pago')
export class ExcepcionesController {
  constructor(private readonly servicio: ExcepcionesService) {}

  @Get()
  listar(@Query() filtro: ListarExcepcionesPagoDto): Promise<PaginaExcepcionesPago> {
    return this.servicio.listar(filtro);
  }

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: number): Promise<DetalleExcepcionPago> {
    return this.servicio.obtener(id);
  }

  @Post(':id/acciones')
  async ejecutarAccion(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: AccionExcepcionPagoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<DetalleExcepcionPago> {
    const resultado = await this.servicio.ejecutarAccion(id, solicitud, usuario.sub);
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.respuesta;
  }
}
