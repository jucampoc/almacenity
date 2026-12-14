import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import type { PaginaClientes, PerfilCliente } from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { ClientesService } from './clientes.service';
import { ActualizarClienteDto } from './dto/actualizar-cliente.dto';
import { CrearClienteDto } from './dto/crear-cliente.dto';
import { ListarClientesDto } from './dto/listar-clientes.dto';

@Permiso('clientes.registrar', 'clientes.gestionar')
@Controller('ventas/clientes')
export class ClientesController {
  constructor(private readonly servicio: ClientesService) {}

  @Get()
  listar(@Query() filtro: ListarClientesDto): Promise<PaginaClientes> {
    return this.servicio.listar(filtro);
  }

  @Permiso('clientes.gestionar')
  @Get('inactivos')
  listarInactivos(@Query() filtro: ListarClientesDto): Promise<PaginaClientes> {
    return this.servicio.listarInactivos(filtro);
  }

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: number): Promise<PerfilCliente> {
    return this.servicio.obtener(id);
  }

  @Post()
  crear(
    @Body() solicitud: CrearClienteDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PerfilCliente> {
    return this.servicio.crear(solicitud, usuario);
  }

  @Permiso('clientes.gestionar')
  @Patch(':id')
  actualizar(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarClienteDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<PerfilCliente> {
    return this.servicio.actualizar(id, solicitud, usuario);
  }

  @Permiso('clientes.gestionar')
  @Post(':id/desactivar')
  @HttpCode(204)
  desactivar(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.desactivar(id, usuario);
  }

  @Permiso('clientes.gestionar')
  @Post(':id/reactivar')
  @HttpCode(204)
  reactivar(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<void> {
    return this.servicio.reactivar(id, usuario);
  }
}
