import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type {
  DetalleDevolucion,
  PaginaDevoluciones,
  PaginaPedidosParaDevolucion,
  PedidoParaDevolucion,
} from '@almacenity/tipos';
import { Permiso } from '../../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../../comun/validacion/validar-id';
import { VALIDAR_NUMERO_PEDIDO } from '../dto/validar-numero';
import {
  FiltroFotoDemasiadoGrande,
  TAMANO_MAXIMO_FOTO,
} from '../../inventario/filtro-foto-demasiado-grande';
import { BuscarPedidosDevolucionDto } from './dto/buscar-pedidos-devolucion.dto';
import { ListarDevolucionesDto } from './dto/listar-devoluciones.dto';
import { FotosDevolucionService } from './fotos-devolucion.service';
import { ResolverDevolucionDto } from './dto/resolver-devolucion.dto';
import { DevolucionesService } from './devoluciones.service';

interface ArchivoSubido {
  buffer: Buffer;
}

@Permiso('devoluciones.gestionar')
@Controller('ventas/devoluciones')
export class DevolucionesController {
  constructor(
    private readonly servicio: DevolucionesService,
    private readonly fotos: FotosDevolucionService,
  ) {}

  @Get()
  listar(@Query() filtro: ListarDevolucionesDto): Promise<PaginaDevoluciones> {
    return this.servicio.listar(filtro);
  }

  @Get('pedidos')
  buscarPedidosEntregados(
    @Query() filtro: BuscarPedidosDevolucionDto,
  ): Promise<PaginaPedidosParaDevolucion> {
    return this.servicio.buscarPedidosEntregados(filtro);
  }

  @Get('pedidos/:numero')
  buscarPedido(
    @Param('numero', VALIDAR_NUMERO_PEDIDO) numero: string | number,
  ): Promise<PedidoParaDevolucion> {
    return this.servicio.buscarPedido(Number(numero));
  }

  @Get(':id')
  obtener(@Param('id', VALIDAR_ID) id: string | number): Promise<DetalleDevolucion> {
    return this.servicio.obtener(Number(id));
  }

  @Post(':id/fotos')
  @UseFilters(FiltroFotoDemasiadoGrande)
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: TAMANO_MAXIMO_FOTO } }))
  subirFoto(
    @Param('id', VALIDAR_ID) id: string | number,
    @UploadedFile() archivo: ArchivoSubido | undefined,
  ): Promise<DetalleDevolucion> {
    return this.fotos.subirFoto(Number(id), archivo?.buffer);
  }

  @Delete(':id/fotos/:fotoId')
  eliminarFoto(
    @Param('id', VALIDAR_ID) id: string | number,
    @Param('fotoId', VALIDAR_ID) fotoId: string | number,
  ): Promise<DetalleDevolucion> {
    return this.fotos.eliminarFoto(Number(id), Number(fotoId));
  }

  @Post(':id/resolver')
  @HttpCode(200)
  resolver(
    @Param('id', VALIDAR_ID) id: string | number,
    @Body() solicitud: ResolverDevolucionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<DetalleDevolucion> {
    return this.servicio.resolver(Number(id), solicitud, usuario.sub);
  }
}
