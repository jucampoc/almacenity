import { Controller, Get, Query } from '@nestjs/common';
import type { ClienteFiltroFacturas, PaginaFacturas } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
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
}
