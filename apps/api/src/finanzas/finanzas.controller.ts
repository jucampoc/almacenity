import { Body, Controller, Get, HttpCode, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import type {
  CobroFactura,
  CuadreRegistrado,
  DetalleCuadre,
  EfectivoPendiente,
  PaginaCuadres,
  PaginaFacturasCompletadas,
  PaginaHistorialCobros,
  PaginaFacturasPorCobrar,
  PaginaTransferenciasPendientes,
  PagosEnRevision,
  RepartidorConCuadres,
  RespuestaConfirmarTransferencia,
  RespuestaRegistrarPago,
} from '@almacenity/tipos';
import { Permiso } from '../comun/decoradores/permiso.decorator';
import { UsuarioActual } from '../comun/decoradores/usuario-actual.decorator';
import type { UsuarioAutenticado } from '../comun/tipos/solicitud-autenticada';
import { VALIDAR_ID } from '../comun/validacion/validar-id';
import { VALIDAR_NUMERO_FACTURA } from '../ventas/dto/validar-numero';
import { ListarCuadresDto } from './dto/listar-cuadres.dto';
import { ListarFacturasPorCobrarDto } from './dto/listar-facturas-por-cobrar.dto';
import { ListarHistorialCobrosDto } from './dto/listar-historial-cobros.dto';
import { ListarTransferenciasPendientesDto } from './dto/listar-transferencias-pendientes.dto';
import { RegistrarCuadreDto } from './dto/registrar-cuadre.dto';
import { RegistrarPagoDto } from './dto/registrar-pago.dto';
import { FinanzasService } from './finanzas.service';

const ESTADO_EXISTENTE = 200;

@Controller('finanzas')
export class FinanzasController {
  constructor(private readonly servicio: FinanzasService) {}

  @Get('cobros/facturas')
  @Permiso('cobros.registrar', 'cobros.ver_todos')
  listarFacturasPorCobrar(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: ListarFacturasPorCobrarDto,
  ): Promise<PaginaFacturasPorCobrar> {
    return this.servicio.listarFacturasPorCobrar(usuario.sub, usuario.permisos, filtro);
  }

  @Get('cobros/facturas-completadas')
  @Permiso('cobros.registrar', 'cobros.ver_todos')
  listarFacturasCompletadas(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: ListarFacturasPorCobrarDto,
  ): Promise<PaginaFacturasCompletadas> {
    return this.servicio.listarFacturasCompletadas(usuario.sub, usuario.permisos, filtro);
  }

  @Get('cobros/historial')
  @Permiso('cobros.registrar', 'cobros.ver_todos', 'pagos.confirmar')
  listarHistorialCobros(
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Query() filtro: ListarHistorialCobrosDto,
  ): Promise<PaginaHistorialCobros> {
    return this.servicio.listarHistorialCobros(usuario.sub, usuario.permisos, filtro);
  }

  @Get('cuadres')
  @Permiso('cuadres.registrar')
  listarCuadres(@Query() filtro: ListarCuadresDto): Promise<PaginaCuadres> {
    return this.servicio.listarCuadres(filtro);
  }

  @Post('cuadres')
  @Permiso('cuadres.registrar')
  registrarCuadre(
    @Body() solicitud: RegistrarCuadreDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<CuadreRegistrado> {
    return this.servicio.registrarCuadre(solicitud, usuario.sub);
  }

  @Get('cuadres/efectivo-pendiente')
  @Permiso('cuadres.registrar')
  listarEfectivoPendiente(): Promise<EfectivoPendiente> {
    return this.servicio.listarEfectivoPendiente();
  }

  @Get('cuadres/efectivo-en-revision')
  @Permiso('cuadres.registrar')
  listarEfectivoEnRevision(): Promise<PagosEnRevision> {
    return this.servicio.listarEfectivoEnRevision();
  }

  @Get('cuadres/repartidores')
  @Permiso('cuadres.registrar')
  listarRepartidoresConCuadres(): Promise<RepartidorConCuadres[]> {
    return this.servicio.listarRepartidoresConCuadres();
  }

  @Get('cuadres/:id')
  @Permiso('cuadres.registrar')
  obtenerCuadre(@Param('id', VALIDAR_ID) id: string | number): Promise<DetalleCuadre> {
    return this.servicio.obtenerCuadre(Number(id));
  }

  @Get('cobros/transferencias-pendientes')
  @Permiso('pagos.confirmar')
  listarTransferenciasPendientes(
    @Query() filtro: ListarTransferenciasPendientesDto,
  ): Promise<PaginaTransferenciasPendientes> {
    return this.servicio.listarTransferenciasPendientes(filtro);
  }

  @Get('cobros/transferencias-en-revision')
  @Permiso('pagos.confirmar')
  listarTransferenciasEnRevision(): Promise<PagosEnRevision> {
    return this.servicio.listarTransferenciasEnRevision();
  }

  @Post('pagos/:id/confirmar')
  @HttpCode(200)
  @Permiso('pagos.confirmar')
  confirmarTransferencia(
    @Param('id', VALIDAR_ID) id: string | number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<RespuestaConfirmarTransferencia> {
    return this.servicio.confirmarTransferencia(Number(id), usuario.sub);
  }

  @Get('facturas/:numero/cobro')
  @Permiso('cobros.registrar', 'cobros.registrar_todos')
  obtenerCobroFactura(
    @Param('numero', VALIDAR_NUMERO_FACTURA) numero: string | number,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ): Promise<CobroFactura> {
    return this.servicio.obtenerCobroFactura(
      Number(numero),
      usuario.sub,
      usuario.permisos.includes('cobros.registrar_todos'),
    );
  }

  @Post('facturas/:numero/pagos')
  @Permiso('cobros.registrar', 'cobros.registrar_todos')
  async registrarPago(
    @Param('numero', VALIDAR_NUMERO_FACTURA) numero: string | number,
    @Body() solicitud: RegistrarPagoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<RespuestaRegistrarPago> {
    const resultado = await this.servicio.registrarPago(
      Number(numero),
      solicitud,
      usuario.sub,
      usuario.permisos.includes('cobros.registrar_todos'),
    );
    if (!resultado.creado) {
      respuesta.status(ESTADO_EXISTENTE);
    }
    return resultado.respuesta;
  }
}
