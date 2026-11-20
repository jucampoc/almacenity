import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import type {
  ClienteFiltroFacturas,
  DetalleFacturaInterna,
  FacturaAnulada,
  PaginaFacturas,
} from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { VALIDAR_NUMERO_FACTURA } from '../dto/validar-numero';
import { AnulacionFacturasService } from './anulacion.service';
import { AnularFacturaDto } from './dto/anular-factura.dto';
import { BuscarClientesFacturasDto } from './dto/buscar-clientes-facturas.dto';
import { ListarFacturasDto } from './dto/listar-facturas.dto';
import { FacturasService } from './facturas.service';

@Permiso('facturas.ver')
@Controller('ventas/facturas')
export class FacturasController {
  constructor(
    private readonly servicio: FacturasService,
    private readonly anulacion: AnulacionFacturasService,
  ) {}

  @Get()
  listar(@Query() filtro: ListarFacturasDto): Promise<PaginaFacturas> {
    return this.servicio.listar(filtro);
  }

  @Get('clientes')
  buscarClientes(@Query() filtro: BuscarClientesFacturasDto): Promise<ClienteFiltroFacturas[]> {
    return this.servicio.buscarClientes(filtro);
  }

  @Get('clientes/:id')
  obtenerCliente(@Param('id', VALIDAR_ID) id: number): Promise<ClienteFiltroFacturas> {
    return this.servicio.obtenerCliente(id);
  }

  @Get(':numero')
  obtenerDetalle(
    @Param('numero', VALIDAR_NUMERO_FACTURA) numero: string | number,
  ): Promise<DetalleFacturaInterna> {
    return this.servicio.obtenerDetalle(Number(numero));
  }

  @Permiso('facturas.anular')
  @Post(':numero/anular')
  @HttpCode(200)
  anularFactura(
    @Param('numero', VALIDAR_NUMERO_FACTURA) numero: string | number,
    @Body() solicitud: AnularFacturaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<FacturaAnulada> {
    return this.anulacion.anularFactura(Number(numero), solicitud, usuario.sub);
  }
}
