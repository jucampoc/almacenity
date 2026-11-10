import { Controller, Get, Param, Query } from '@nestjs/common';
import type {
  ClienteFiltroFacturas,
  DetalleFacturaInterna,
  PaginaFacturas,
} from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { VALIDAR_NUMERO_FACTURA } from '../dto/validar-numero';
import { BuscarClientesFacturasDto } from './dto/buscar-clientes-facturas.dto';
import { ListarFacturasDto } from './dto/listar-facturas.dto';
import { FacturasService } from './facturas.service';

@Permiso('facturas.ver')
@Controller('ventas/facturas')
export class FacturasController {
  constructor(private readonly servicio: FacturasService) {}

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
}
