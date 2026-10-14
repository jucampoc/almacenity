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
  AlertaStock,
  CargaToken,
  Categoria,
  CategoriaConConteo,
  FotoProducto,
  MovimientoRegistrado,
  PaginaMovimientos,
  PrecioHistorial,
  ProductoDetalle,
  ProductoDetalleConCostos,
  ProductoResumen,
  ResultadoMoverProductos,
  ResumenAlertas,
  UbicacionConConteo,
  VarianteConCosto,
  VarianteResumen,
} from '@almacenity/tipos';
import { Roles } from '../comun/decoradores/roles.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { AlertasStockService } from './alertas/alertas-stock.service';
import { ActualizarProductoDto } from './dto/actualizar-producto.dto';
import { ActualizarVarianteDto } from './dto/actualizar-variante.dto';
import { AsignarUbicacionDto } from './dto/asignar-ubicacion.dto';
import { CrearCategoriaDto } from './dto/crear-categoria.dto';
import { MoverProductosDto } from './dto/mover-productos.dto';
import { RenombrarCategoriaDto } from './dto/renombrar-categoria.dto';
import { CrearProductoDto } from './dto/crear-producto.dto';
import { ListarAlertasDto } from './dto/listar-alertas.dto';
import { ListarMovimientosDto } from './dto/listar-movimientos.dto';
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
    private readonly alertas: AlertasStockService,
  ) {}

  @Roles('encargada')
  @Get('alertas-stock/resumen')
  obtenerResumenAlertas(): Promise<ResumenAlertas> {
    return this.alertas.obtenerResumen();
  }

  @Roles('encargada')
  @Get('alertas-stock')
  listarAlertas(@Query() filtro: ListarAlertasDto): Promise<AlertaStock[]> {
    return this.alertas.listarAlertas(filtro);
  }

  @Roles('encargada')
  @Patch('variantes/:id')
  actualizarVariante(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarVarianteDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<VarianteResumen | VarianteConCosto> {
    return this.servicio.actualizarVariante(id, solicitud, usuario.rol);
  }

  @Roles('encargada', 'empacador')
  @Get('categorias')
  listarCategorias(): Promise<CategoriaConConteo[]> {
    return this.servicio.listarCategorias();
  }

  @Roles('encargada')
  @Post('categorias')
  crearCategoria(@Body() solicitud: CrearCategoriaDto): Promise<Categoria> {
    return this.servicio.crearCategoria(solicitud);
  }

  @Roles('encargada')
  @Patch('categorias/:id')
  renombrarCategoria(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: RenombrarCategoriaDto,
  ): Promise<Categoria> {
    return this.servicio.renombrarCategoria(id, solicitud);
  }

  @Roles('encargada')
  @Post('categorias/:id/mover-productos')
  @HttpCode(200)
  moverProductos(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: MoverProductosDto,
  ): Promise<ResultadoMoverProductos> {
    return this.servicio.moverProductos(id, solicitud);
  }

  @Roles('encargada')
  @Delete('categorias/:id')
  @HttpCode(204)
  eliminarCategoria(@Param('id', VALIDAR_ID) id: number): Promise<void> {
    return this.servicio.eliminarCategoria(id);
  }

  @Roles('encargada', 'empacador')
  @Get('productos')
  listarProductos(@Query() filtro: ListarProductosDto): Promise<ProductoResumen[]> {
    return this.servicio.listarProductos(filtro);
  }

  @Roles('encargada', 'empacador')
  @Get('productos/:id')
  obtenerProducto(
    @Param('id', VALIDAR_ID) id: number,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    return this.servicio.obtenerProducto(id, usuario.rol);
  }

  @Roles('encargada')
  @Post('productos')
  crearProducto(
    @Body() solicitud: CrearProductoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    return this.servicio.crearProducto(solicitud, usuario.sub, usuario.rol);
  }

  @Roles('encargada')
  @Patch('productos/:id')
  actualizarProducto(
    @Param('id', VALIDAR_ID) id: number,
    @Body() solicitud: ActualizarProductoDto,
    @UsuarioActual() usuario: CargaToken,
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    return this.servicio.actualizarProducto(id, solicitud, usuario.rol);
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

  @Roles('dueno', 'encargada')
  @Get('productos/:id/movimientos')
  listarMovimientos(
    @Param('id', VALIDAR_ID) id: number,
    @Query() filtro: ListarMovimientosDto,
  ): Promise<PaginaMovimientos> {
    return this.movimientos.listarHistorial(id, filtro);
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
