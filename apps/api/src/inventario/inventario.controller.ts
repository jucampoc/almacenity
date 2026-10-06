import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { CargaToken, Categoria, ProductoDetalle, ProductoResumen } from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { ActualizarProductoDto } from './dto/actualizar-producto.dto';
import { CrearCategoriaDto } from './dto/crear-categoria.dto';
import { CrearProductoDto } from './dto/crear-producto.dto';
import { ListarProductosDto } from './dto/listar-productos.dto';
import { InventarioService } from './inventario.service';

@Controller('inventario')
export class InventarioController {
  constructor(private readonly servicio: InventarioService) {}

  @Roles('encargada', 'empacador')
  @Get('categorias')
  listarCategorias(): Promise<Categoria[]> {
    return this.servicio.listarCategorias();
  }

  @Roles('encargada')
  @Post('categorias')
  crearCategoria(@Body() solicitud: CrearCategoriaDto): Promise<Categoria> {
    return this.servicio.crearCategoria(solicitud);
  }

  @Roles('encargada', 'empacador')
  @Get('productos')
  listarProductos(@Query() filtro: ListarProductosDto): Promise<ProductoResumen[]> {
    return this.servicio.listarProductos(filtro);
  }

  @Roles('encargada', 'empacador')
  @Get('productos/:id')
  obtenerProducto(@Param('id', VALIDAR_ID) id: number): Promise<ProductoDetalle> {
    return this.servicio.obtenerProducto(id);
  }

  @Roles('encargada')
  @Post('productos')
  crearProducto(
    @Body() solicitud: CrearProductoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<ProductoDetalle> {
    return this.servicio.crearProducto(solicitud, usuario.sub);
  }

  @Roles('encargada')
  @Patch('productos/:id')
  actualizarProducto(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarProductoDto,
  ): Promise<ProductoDetalle> {
    return this.servicio.actualizarProducto(id, solicitud);
  }
}
