import { Controller, Get, Query } from '@nestjs/common';
import type { PaginaFacturasPorCobrar } from '@almacenity/tipos';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { ListarFacturasPorCobrarDto } from './dto/listar-facturas-por-cobrar.dto';
import { FinanzasService } from './finanzas.service';

@Controller('finanzas')
export class FinanzasController {
  constructor(private readonly servicio: FinanzasService) {}

  @Get('cobros/facturas')
  @Permiso('cobros.registrar')
  listarFacturasPorCobrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: ListarFacturasPorCobrarDto,
  ): Promise<PaginaFacturasPorCobrar> {
    return this.servicio.listarFacturasPorCobrar(usuario.sub, filtro);
  }
}
