import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type {
  CargaToken,
  Categoria,
  FotoProducto,
  MovimientoRegistrado,
  PrecioHistorial,
  ProductoDetalle,
  ProductoResumen,
  UbicacionConConteo,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { ActualizarProductoDto } from './dto/actualizar-producto.dto';
import { AsignarUbicacionDto } from './dto/asignar-ubicacion.dto';
import { CrearCategoriaDto } from './dto/crear-categoria.dto';
import { CrearProductoDto } from './dto/crear-producto.dto';
import { ListarProductosDto } from './dto/listar-productos.dto';
import { ProgramarPrecioDto } from './dto/programar-precio.dto';
import { RegistrarAjusteDto } from './dto/registrar-ajuste.dto';
import { RegistrarEntradaDto } from './dto/registrar-entrada.dto';
import { RegistrarSalidaDto } from './dto/registrar-salida.dto';
import { SubirFotoDto } from './dto/subir-foto.dto';
import { FiltroFotoDemasiadoGrande, TAMANO_MAXIMO_FOTO } from './filtro-foto-demasiado-grande';
import { FotosProductoService } from './fotos-producto.service';
import { MovimientosService } from './movimientos/movimientos.service';
import { InventarioService } from './inventario.service';

interface ArchivoSubido {
  buffer: Buffer;
}

@Controller('inventario')
export class InventarioController {
  constructor(
    private readonly servicio: InventarioService,
    private readonly fotos: FotosProductoService,
    private readonly movimientos: MovimientosService,
  ) {}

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

  @Roles('encargada', 'empacador')
  @Get('ubicaciones')
  listarUbicaciones(): Promise<UbicacionConConteo[]> {
    return this.servicio.listarUbicaciones();
  }

  @Roles('encargada', 'empacador')
  @Put('productos/:id/ubicacion')
  asignarUbicacion(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: AsignarUbicacionDto,
  ): Promise<ProductoResumen> {
    return this.servicio.asignarUbicacion(id, solicitud);
  }

  @Roles('encargada', 'empacador')
  @Delete('productos/:id/ubicacion')
  quitarUbicacion(@Param('id', VALIDAR_ID) id: number): Promise<ProductoResumen> {
    return this.servicio.quitarUbicacion(id);
  }

  @Roles('encargada')
  @Get('productos/:id/precios')
  listarPrecios(@Param('id', VALIDAR_ID) id: number): Promise<PrecioHistorial[]> {
    return this.servicio.listarPrecios(id);
  }

  @Roles('encargada')
  @Post('productos/:id/precios')
  programarPrecio(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ProgramarPrecioDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<PrecioHistorial> {
    return this.servicio.programarPrecio(id, solicitud, usuario.sub);
  }

  @Roles('encargada')
  @Delete('productos/:id/precios/:precioId')
  @HttpCode(204)
  cancelarPrecio(
    @Param('id', VALIDAR_ID) id: number,
    @Param('precioId', VALIDAR_ID) precioId: number,
  ): Promise<void> {
    return this.servicio.cancelarPrecio(id, precioId);
  }

  @Roles('encargada')
  @Post('productos/:id/fotos')
  @UseFilters(FiltroFotoDemasiadoGrande)
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: TAMANO_MAXIMO_FOTO } }))
  subirFoto(
    @Param('id', VALIDAR_ID) id: number,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Body() datos: SubirFotoDto,
  ): Promise<FotoProducto> {
    return this.fotos.subirFoto(id, archivo?.buffer, datos.varianteId);
  }

  @Roles('encargada')
  @Patch('productos/:id/fotos/:fotoId/principal')
  marcarFotoPrincipal(
    @Param('id', VALIDAR_ID) id: number,
    @Param('fotoId', VALIDAR_ID) fotoId: number,
  ): Promise<FotoProducto> {
    return this.fotos.marcarPrincipal(id, fotoId);
  }

  @Roles('encargada')
  @Delete('productos/:id/fotos/:fotoId')
  @HttpCode(204)
  eliminarFoto(
    @Param('id', VALIDAR_ID) id: number,
    @Param('fotoId', VALIDAR_ID) fotoId: number,
  ): Promise<void> {
    return this.fotos.eliminarFoto(id, fotoId);
  }

  @Roles('encargada')
  @Post('movimientos/entradas')
  registrarEntrada(
    @Body() solicitud: RegistrarEntradaDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<MovimientoRegistrado[]> {
    return this.movimientos.registrarEntrada(solicitud, usuario.sub);
  }

  @Roles('encargada')
  @Post('movimientos/salidas')
  registrarSalida(
    @Body() solicitud: RegistrarSalidaDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<MovimientoRegistrado[]> {
    return this.movimientos.registrarSalida(solicitud, usuario.sub);
  }

  @Roles('encargada')
  @Post('movimientos/ajustes')
  registrarAjuste(
    @Body() solicitud: RegistrarAjusteDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<MovimientoRegistrado[]> {
    return this.movimientos.registrarAjuste(solicitud, usuario.sub);
  }
}
