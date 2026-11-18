import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { PaginaFacturasPorCobrar, RespuestaRegistrarPago } from '@almacenity/tipos';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { VALIDAR_NUMERO_FACTURA } from '../ventas/dto/validar-numero';
import { ListarFacturasPorCobrarDto } from './dto/listar-facturas-por-cobrar.dto';
import { RegistrarPagoDto } from './dto/registrar-pago.dto';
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

  @Post('facturas/:numero/pagos')
  @Permiso('cobros.registrar')
  registrarPago(
    @Param('numero', VALIDAR_NUMERO_FACTURA) numero: string | number,
    @Body() solicitud: RegistrarPagoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaRegistrarPago> {
    return this.servicio.registrarPago(Number(numero), solicitud, usuario.sub);
  }
}
