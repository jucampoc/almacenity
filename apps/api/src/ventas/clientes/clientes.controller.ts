import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import type { ClienteResumen, PaginaClientes } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ClientesService } from './clientes.service';
import { CrearClienteDto } from './dto/crear-cliente.dto';
import { ListarClientesDto } from './dto/listar-clientes.dto';

@Permiso('clientes.registrar')
@Controller('ventas/clientes')
export class ClientesController {
  constructor(private readonly servicio: ClientesService) {}

  @Get()
  listar(@Query() filtro: ListarClientesDto): Promise<PaginaClientes> {
    return this.servicio.listar(filtro);
  }

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: number): Promise<ClienteResumen> {
    return this.servicio.obtener(id);
  }

  @Post()
  crear(@Body() solicitud: CrearClienteDto): Promise<ClienteResumen> {
    return this.servicio.crear(solicitud);
  }
}
