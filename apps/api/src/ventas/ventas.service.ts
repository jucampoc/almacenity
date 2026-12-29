import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AutorCancelacion,
  BusquedaClientesPedidos,
  CancelacionPedido,
  ClienteFiltroPedidos,
  DetallePedidoCliente,
  DetallePedidoEmpleado,
  ErrorPrecioCambiado,
  ErrorVersionPedido,
  FacturaPedidoCliente,
  FiltroMisPedidos,
  FiltroPedidosEmpleado,
  LineaPrecioCambiado,
  LineaSolicitudPedido,
  PaginaMisPedidos,
  PaginaPedidosEmpleado,
  PedidoCliente,
  PedidoConCliente,
  ResumenPedidoCliente,
  ResumenPedidoEmpleado,
  ResumenPedidosPendientes,
  SolicitudCrearPedidoCliente,
  SolicitudCrearPedidoPorCliente,
  SolicitudCancelarPedido,
  SolicitudEditarPedido,
  Permiso,
} from '@almacenity/tipos';
import { calcularPrecioMayorista } from '@almacenity/tipos';
import { tienePermiso } from '../comun/permisos/permisos';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import { Origen, Prisma } from '../generated/prisma/client';
import {
  aPorcentaje,
  calcularPrecioFinalVigente,
  calcularPrecioVigente,
} from '../inventario/inventario.service';
import {
  aNumero,
  aReglaMayorista,
  MENSAJE_MAYORISTA_NO_DISPONIBLE,
  mensajeCompraMinima,
  reglaPorCodigo,
  type ReglaMayorista,
} from '../inventario/mayorista/reglas-mayorista';
import { rangoFechas } from '../inventario/movimientos/historial';
import type {
  Transaccion,
  VarianteBloqueada,
} from '../inventario/movimientos/movimientos.repository';
import { nombreVariante } from '../inventario/movimientos/movimientos.service';
import { ReservasService } from '../inventario/reservas/reservas.service';
import {
  aClienteResumen,
  MENSAJE_CLIENTE_INEXISTENTE,
  ORDEN_NATURAL,
} from './clientes/clientes.service';
import { AvisosPedidosService } from './avisos/avisos-pedidos.service';
import { aFacturaPedidoCliente, aPlanCuotasConEstado } from './facturas/facturas.mapeo';
import {
  VentasRepository,
  type ClienteDeUsuario,
  type DescuentoProducto,
  type DetalleNuevo,
  type PedidoConDetalles,
  type PedidoConFactura,
  type PedidoBloqueado,
  type PedidoCreado,
  type PedidoGestion,
  type PedidoResumido,
  type PedidoResumidoEmpleado,
  type PrecioProducto,
} from './ventas.repository';

export const MENSAJE_PRECIO_CAMBIADO = 'El precio de algunos productos cambió';
export const MENSAJE_SIN_CLIENTE =
  'Tu usuario no tiene un registro de cliente activo. Comunícate con la bodega para hacer pedidos.';
export const MENSAJE_CLAVE_AJENA = 'La clave de idempotencia ya se usó en otro pedido';
export const MENSAJE_CLIENTE_NO_DISPONIBLE = 'El cliente no existe o está inactivo';
export const MENSAJE_PEDIDO_INEXISTENTE = 'El pedido no existe';
export const POR_PAGINA_MIS_PEDIDOS = 20;
export const POR_PAGINA_PEDIDOS = 20;
export const MAXIMO_CLIENTES_FILTRO_PEDIDOS = 10;
const MAXIMO_ID = 2147483647;
export const MENSAJE_VERSION_CAMBIADA =
  'El pedido cambió mientras lo editabas. Recárgalo para ver la versión actual.';
export const MENSAJE_PEDIDO_CANCELADO = 'Este pedido fue cancelado y no se puede modificar';
export const MENSAJE_PEDIDO_NO_EDITABLE = 'Este pedido ya fue facturado y no se puede editar';
export const MENSAJE_FACTURADO_NO_CANCELABLE =
  'Este pedido ya fue facturado; para cancelarlo hay que anular su factura';
export const MENSAJE_PEDIDO_NO_CANCELABLE = 'Este pedido ya no se puede cancelar';
export const MENSAJE_PEDIDO_AJENO = 'Solo puedes modificar los pedidos que creaste';
const PERMISO_GESTION_TOTAL: Permiso = 'pedidos.gestionar_todos';
const PERMISO_VER_TODOS: Permiso = 'pedidos.ver_todos';
export const MENSAJE_MOTIVO_OBLIGATORIO =
  'El motivo de la cancelación es obligatorio (entre 3 y 300 caracteres)';

export class VersionCambiadaException<P> extends ConflictException {
  constructor(readonly pedido: P) {
    const cuerpo: ErrorVersionPedido<P> = {
      statusCode: 409,
      message: MENSAJE_VERSION_CAMBIADA,
      error: 'Conflict',
      pedido,
    };
    super(cuerpo);
  }
}

export type ActorPedido =
  | { tipo: 'cliente'; usuarioId: number; clienteId: number }
  | { tipo: 'empleado'; usuarioId: number; permisos: readonly string[] };

export interface DetalleActual {
  varianteId: number;
  cantidad: number;
  precioUnitario: Prisma.Decimal;
}

export interface DiferenciaLineas {
  ajustes: { varianteId: number; cantidad: number }[];
  conservadas: LineaSolicitudPedido[];
  nuevas: LineaSolicitudPedido[];
  quitadas: number[];
}

export function calcularDiferencias(
  actuales: DetalleActual[],
  solicitadas: LineaSolicitudPedido[],
): DiferenciaLineas {
  const porVariante = new Map(
    actuales.map(function (detalle) {
      return [detalle.varianteId, detalle] as const;
    }),
  );
  const pedidas = new Set(
    solicitadas.map(function (linea) {
      return linea.varianteId;
    }),
  );
  const diferencia: DiferenciaLineas = { ajustes: [], conservadas: [], nuevas: [], quitadas: [] };
  for (const linea of solicitadas) {
    const actual = porVariante.get(linea.varianteId);
    if (actual) {
      diferencia.conservadas.push(linea);
      if (linea.cantidad !== actual.cantidad) {
        diferencia.ajustes.push({
          varianteId: linea.varianteId,
          cantidad: linea.cantidad - actual.cantidad,
        });
      }
    } else {
      diferencia.nuevas.push(linea);
      diferencia.ajustes.push({ varianteId: linea.varianteId, cantidad: linea.cantidad });
    }
  }
  for (const actual of actuales) {
    if (!pedidas.has(actual.varianteId)) {
      diferencia.quitadas.push(actual.varianteId);
      diferencia.ajustes.push({ varianteId: actual.varianteId, cantidad: -actual.cantidad });
    }
  }
  return diferencia;
}

export function normalizarNota(nota: string | null | undefined): string | null {
  return nota?.trim() || null;
}

export function esEdicionIdentica(
  actuales: DetalleActual[],
  notaActual: string | null,
  solicitud: SolicitudEditarPedido,
): boolean {
  const diferencia = calcularDiferencias(actuales, solicitud.lineas);
  return (
    diferencia.ajustes.length === 0 && normalizarNota(solicitud.nota) === normalizarNota(notaActual)
  );
}

export function mismaVersion(actualizadoEn: Date, versionEsperada: string): boolean {
  return new Date(versionEsperada).getTime() === actualizadoEn.getTime();
}

export class PrecioCambiadoException extends ConflictException {
  constructor(readonly lineas: LineaPrecioCambiado[]) {
    const cuerpo: ErrorPrecioCambiado = {
      statusCode: 409,
      message: MENSAJE_PRECIO_CAMBIADO,
      error: 'Conflict',
      lineas,
    };
    super(cuerpo);
  }
}

export interface ResultadoCrearPedido {
  pedido: PedidoCliente;
  creado: boolean;
}

export interface ResultadoCrearPedidoPorCliente {
  pedido: PedidoConCliente;
  creado: boolean;
}

export interface ResultadoCreacion {
  pedido: PedidoCreado;
  creado: boolean;
}

export interface AutorPedido {
  creadoPorId: number;
  obtenerCliente: (tx: Transaccion) => Promise<ClienteDeUsuario>;
}

export function aCentavos(valor: number | Prisma.Decimal): number {
  return new Prisma.Decimal(valor).mul(100).toDecimalPlaces(0).toNumber();
}

function desdeCentavos(centavos: number): number {
  return centavos / 100;
}

export function aPedidoCliente(pedido: PedidoConDetalles): PedidoCliente {
  return {
    id: pedido.id,
    numero: pedido.numero,
    estado: pedido.estado,
    fecha: pedido.creadoEn.toISOString(),
    nota: pedido.nota,
    mayorista: pedido.mayorista,
    total: pedido.total.toNumber(),
    lineas: pedido.detalles.map(function (detalle) {
      const producto = detalle.variante.producto;
      return {
        varianteId: detalle.varianteId,
        codigo: producto.codigo,
        nombre: producto.nombre,
        variante: producto.manejaVariantes ? detalle.variante.nombre : null,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario.toNumber(),
        subtotal: desdeCentavos(aCentavos(detalle.precioUnitario) * detalle.cantidad),
      };
    }),
  };
}

export function aDetallePedidoCliente(pedido: PedidoConFactura): DetallePedidoCliente {
  const factura = pedido.factura;
  const vigente: FacturaPedidoCliente | null =
    factura && factura.estado !== 'anulada' ? aFacturaPedidoCliente(factura) : null;
  return {
    ...aPedidoCliente(pedido),
    factura: vigente,
    planCuotas: null,
    fechaEntrega: pedido.fechaEntrega ? pedido.fechaEntrega.toISOString() : null,
    version: pedido.actualizadoEn.toISOString(),
    cancelacion:
      pedido.estado === 'cancelado' && pedido.fechaCancelacion
        ? {
            motivo: pedido.motivoCancelacion,
            fecha: pedido.fechaCancelacion.toISOString(),
            canceladoPor: autorCancelacion(pedido),
          }
        : null,
  };
}

function autorCancelacion(pedido: PedidoConFactura): AutorCancelacion {
  return pedido.canceladoPorId !== null && pedido.canceladoPorId === pedido.cliente.usuarioId
    ? 'cliente'
    : 'bodega';
}

export function aCancelacionEmpleado(pedido: PedidoGestion): CancelacionPedido | null {
  if (pedido.estado !== 'cancelado' || pedido.fechaCancelacion === null) {
    return null;
  }
  return {
    motivo: pedido.motivoCancelacion,
    fecha: pedido.fechaCancelacion.toISOString(),
    canceladoPor: pedido.canceladoPor,
  };
}

export function aDetallePedidoEmpleado(pedido: PedidoGestion): DetallePedidoEmpleado {
  const detalle = aDetallePedidoCliente(pedido);
  const base = aPedidoCliente(pedido);
  return {
    ...base,
    lineas: base.lineas.map(function (linea, indice) {
      return { ...linea, pedidoDetalleId: pedido.detalles[indice].id };
    }),
    version: detalle.version,
    cliente: aClienteResumen(pedido.cliente),
    creadoPor: pedido.creadoPor,
    factura: detalle.factura,
    fechaEntrega: detalle.fechaEntrega,
    cancelacion: aCancelacionEmpleado(pedido),
  };
}

export function aResumenPedidoCliente(
  pedido: PedidoResumido,
  unidades: number,
): ResumenPedidoCliente {
  return {
    numero: pedido.numero,
    fecha: pedido.creadoEn.toISOString(),
    estado: pedido.estado,
    total: pedido.total.toNumber(),
    unidades,
    lineas: pedido._count.detalles,
  };
}

export function aResumenPedidoEmpleado(
  pedido: PedidoResumidoEmpleado,
  unidades: number,
): ResumenPedidoEmpleado {
  return {
    ...aResumenPedidoCliente(pedido, unidades),
    mayorista: pedido.mayorista,
    cliente: { id: pedido.cliente.id, nombre: pedido.cliente.nombre },
  };
}

function exigirClienteRegistrado(cliente: ClienteDeUsuario | null): ClienteDeUsuario {
  if (!cliente) {
    throw new ForbiddenException(MENSAJE_SIN_CLIENTE);
  }
  return cliente;
}

function exigirClienteActivo(cliente: ClienteDeUsuario | null): ClienteDeUsuario {
  if (!cliente || !cliente.activo) {
    throw new ForbiddenException(MENSAJE_SIN_CLIENTE);
  }
  return cliente;
}

function resolverExistente(pedido: PedidoCreado, creadoPorId: number): ResultadoCreacion {
  if (pedido.creadoPorId !== creadoPorId) {
    throw new ConflictException(MENSAJE_CLAVE_AJENA);
  }
  return { pedido, creado: false };
}

function exigirClienteDisponible(cliente: ClienteDeUsuario | null): ClienteDeUsuario {
  if (!cliente || !cliente.activo) {
    throw new BadRequestException(MENSAJE_CLIENTE_NO_DISPONIBLE);
  }
  return cliente;
}

export function verificarAcceso(
  pedido: PedidoBloqueado | null,
  actor: ActorPedido,
  permisoSobreTodos: Permiso,
): PedidoBloqueado {
  if (!pedido) {
    throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
  }
  if (actor.tipo === 'cliente') {
    if (pedido.clienteId !== actor.clienteId) {
      throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
    }
    return pedido;
  }
  if (!tienePermiso(actor.permisos, permisoSobreTodos) && pedido.creadoPorId !== actor.usuarioId) {
    throw new ForbiddenException(MENSAJE_PEDIDO_AJENO);
  }
  return pedido;
}

function validarSinRepetidas(solicitud: { lineas: LineaSolicitudPedido[] }): void {
  const vistas = new Set<number>();
  for (const linea of solicitud.lineas) {
    if (vistas.has(linea.varianteId)) {
      throw new BadRequestException(
        `La variante ${linea.varianteId} aparece más de una vez en el pedido`,
      );
    }
    vistas.add(linea.varianteId);
  }
}

function preciosDe(precios: PrecioProducto[], productoId: number): PrecioProducto[] {
  return precios.filter(function (precio) {
    return precio.productoId === productoId;
  });
}

function precioDeVenta(
  precios: PrecioProducto[],
  producto: DescuentoProducto | undefined,
  regla: ReglaMayorista | null,
  ahora: Date,
): number | null {
  const descuento = producto?.descuentoPorcentaje ?? null;
  const normal = calcularPrecioVigente(precios, ahora);
  if (!regla || normal === null) {
    return calcularPrecioFinalVigente(precios, descuento, ahora);
  }
  return calcularPrecioMayorista(normal, aPorcentaje(descuento), {
    descuentoGeneral: regla.descuentoGeneral,
    precioMayorista: aNumero(producto?.precioMayorista ?? null),
  });
}

@Injectable()
export class VentasService {
  constructor(
    private readonly repositorio: VentasRepository,
    private readonly reservas: ReservasService,
    private readonly avisos: AvisosPedidosService,
  ) {}

  async crearPedidoCliente(
    solicitud: SolicitudCrearPedidoCliente,
    usuarioId: number,
  ): Promise<ResultadoCrearPedido> {
    const repositorio = this.repositorio;
    const resultado = await this.crearPedido(solicitud, {
      creadoPorId: usuarioId,
      obtenerCliente: async function (tx) {
        return exigirClienteActivo(await repositorio.buscarClienteDeUsuario(usuarioId, tx));
      },
    });
    return { pedido: aPedidoCliente(resultado.pedido), creado: resultado.creado };
  }

  async crearPedidoPorCliente(
    solicitud: SolicitudCrearPedidoPorCliente,
    usuarioId: number,
  ): Promise<ResultadoCrearPedidoPorCliente> {
    const repositorio = this.repositorio;
    const resultado = await this.crearPedido(solicitud, {
      creadoPorId: usuarioId,
      obtenerCliente: async function (tx) {
        return exigirClienteDisponible(
          await repositorio.buscarClientePorId(solicitud.clienteId, tx),
        );
      },
    });
    return {
      pedido: {
        ...aPedidoCliente(resultado.pedido),
        cliente: aClienteResumen(resultado.pedido.cliente),
      },
      creado: resultado.creado,
    };
  }

  async crearPedido(
    solicitud: SolicitudCrearPedidoCliente,
    autor: AutorPedido,
  ): Promise<ResultadoCreacion> {
    validarSinRepetidas(solicitud);
    const crear = this.crearEnTransaccion.bind(this);
    let resultado: ResultadoCreacion;
    try {
      resultado = await this.repositorio.enTransaccion(function (tx) {
        return crear(tx, solicitud, autor);
      });
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'pedidos', 'clave_idempotencia')) {
        throw error;
      }
      const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia);
      if (!existente) {
        throw new ConflictException(MENSAJE_CLAVE_AJENA);
      }
      return resolverExistente(existente, autor.creadoPorId);
    }
    if (resultado.creado) {
      this.avisos.pedidoCreado(resultado.pedido);
    }
    return resultado;
  }

  private async crearEnTransaccion(
    tx: Transaccion,
    solicitud: SolicitudCrearPedidoCliente,
    autor: AutorPedido,
  ): Promise<ResultadoCreacion> {
    const cliente = await autor.obtenerCliente(tx);
    await this.repositorio.bloquearClave(tx, solicitud.claveIdempotencia);
    const existente = await this.repositorio.buscarPedidoPorClave(solicitud.claveIdempotencia, tx);
    if (existente) {
      return resolverExistente(existente, autor.creadoPorId);
    }

    const regla = solicitud.codigoMayorista
      ? await this.exigirReglaMayorista(tx, solicitud.codigoMayorista)
      : null;
    const variantes = await this.reservas.reservar(tx, solicitud.lineas);
    const cotizacion = await this.cotizar(tx, solicitud.lineas, variantes, regla);
    if (cotizacion.cambiados.length > 0) {
      throw new PrecioCambiadoException(cotizacion.cambiados);
    }
    const totalCentavos = cotizacion.totalCentavos;
    if (regla?.compraMinima && totalCentavos < aCentavos(regla.compraMinima)) {
      throw new BadRequestException(mensajeCompraMinima(regla.compraMinima));
    }
    const detalles = cotizacion.detalles;

    const numero = await this.repositorio.siguienteNumeroPedido(tx, cliente.empresaId);
    const pedido = await this.repositorio.crearPedido(tx, {
      empresaId: cliente.empresaId,
      numero,
      clienteId: cliente.id,
      creadoPorId: autor.creadoPorId,
      total: new Prisma.Decimal(totalCentavos).div(100),
      nota: solicitud.nota?.trim() || null,
      claveIdempotencia: solicitud.claveIdempotencia,
      mayorista: regla !== null,
      origen: Origen.persona,
      detalles,
    });
    return { pedido, creado: true };
  }

  private async exigirReglaMayorista(tx: Transaccion, codigo: string): Promise<ReglaMayorista> {
    const regla = reglaPorCodigo(await this.repositorio.buscarCatalogoMayorista(tx), codigo);
    if (!regla) {
      throw new ConflictException(MENSAJE_MAYORISTA_NO_DISPONIBLE);
    }
    return regla;
  }

  private async cotizar(
    tx: Transaccion,
    lineas: LineaSolicitudPedido[],
    variantes: VarianteBloqueada[],
    regla: ReglaMayorista | null,
  ): Promise<{
    detalles: DetalleNuevo[];
    cambiados: LineaPrecioCambiado[];
    totalCentavos: number;
  }> {
    const ahora = new Date();
    const productos = new Set<number>();
    for (const linea of lineas) {
      const variante = variantes.find(function (fila) {
        return fila.id === linea.varianteId;
      }) as VarianteBloqueada;
      productos.add(variante.productoId);
    }
    const precios =
      productos.size > 0
        ? await this.repositorio.buscarPreciosVigentes(tx, [...productos], ahora)
        : [];
    const descuentos = new Map(
      (productos.size > 0 ? await this.repositorio.buscarDescuentos(tx, [...productos]) : []).map(
        function (fila) {
          return [fila.id, fila] as const;
        },
      ),
    );
    const detalles: DetalleNuevo[] = [];
    const cambiados: LineaPrecioCambiado[] = [];
    let totalCentavos = 0;
    for (const linea of lineas) {
      const variante = variantes.find(function (fila) {
        return fila.id === linea.varianteId;
      }) as VarianteBloqueada;
      const precio = precioDeVenta(
        preciosDe(precios, variante.productoId),
        descuentos.get(variante.productoId),
        regla,
        ahora,
      );
      if (precio === null || aCentavos(precio) !== aCentavos(linea.precioEsperado)) {
        cambiados.push({
          varianteId: linea.varianteId,
          nombre: nombreVariante(variante),
          precioEsperado: linea.precioEsperado,
          precioActual: precio,
        });
        continue;
      }
      totalCentavos += aCentavos(precio) * linea.cantidad;
      detalles.push({
        varianteId: linea.varianteId,
        cantidad: linea.cantidad,
        precioUnitario: new Prisma.Decimal(precio),
        costoUnitario: new Prisma.Decimal(variante.costoPromedio),
      });
    }
    return { detalles, cambiados, totalCentavos };
  }

  async editarPedido<P>(
    numero: number,
    solicitud: SolicitudEditarPedido,
    actor: ActorPedido,
    mapear: (pedido: PedidoGestion) => P,
  ): Promise<P> {
    validarSinRepetidas(solicitud);
    const editar = this.editarEnTransaccion.bind(this);
    const pedido = await this.repositorio.enTransaccion(function (tx) {
      return editar(tx, numero, solicitud, actor, mapear);
    });
    return mapear(pedido);
  }

  private async editarEnTransaccion<P>(
    tx: Transaccion,
    numero: number,
    solicitud: SolicitudEditarPedido,
    actor: ActorPedido,
    mapear: (pedido: PedidoGestion) => P,
  ): Promise<PedidoGestion> {
    const bloqueado = verificarAcceso(
      await this.repositorio.bloquearPedido(tx, numero),
      actor,
      PERMISO_GESTION_TOTAL,
    );
    if (bloqueado.estado === 'cancelado') {
      throw new ConflictException(MENSAJE_PEDIDO_CANCELADO);
    }
    if (bloqueado.estado !== 'pendiente') {
      throw new ConflictException(MENSAJE_PEDIDO_NO_EDITABLE);
    }
    const actual = (await this.repositorio.buscarPedidoGestion(
      { id: bloqueado.id },
      tx,
    )) as PedidoGestion;
    if (esEdicionIdentica(actual.detalles, actual.nota, solicitud)) {
      return actual;
    }
    if (!mismaVersion(actual.actualizadoEn, solicitud.versionEsperada)) {
      throw new VersionCambiadaException(mapear(actual));
    }

    const diferencia = calcularDiferencias(actual.detalles, solicitud.lineas);
    const cambiados: LineaPrecioCambiado[] = [];
    const conservadas: { varianteId: number; cantidad: number }[] = [];
    let totalCentavos = 0;
    for (const linea of diferencia.conservadas) {
      const detalle = actual.detalles.find(function (fila) {
        return fila.varianteId === linea.varianteId;
      }) as PedidoGestion['detalles'][number];
      const copiado = detalle.precioUnitario;
      if (aCentavos(copiado) !== aCentavos(linea.precioEsperado)) {
        const producto = detalle.variante.producto;
        cambiados.push({
          varianteId: linea.varianteId,
          nombre: producto.manejaVariantes
            ? `${producto.nombre} (${detalle.variante.nombre})`
            : producto.nombre,
          precioEsperado: linea.precioEsperado,
          precioActual: copiado.toNumber(),
        });
        continue;
      }
      totalCentavos += aCentavos(copiado) * linea.cantidad;
      if (linea.cantidad !== detalle.cantidad) {
        conservadas.push({ varianteId: linea.varianteId, cantidad: linea.cantidad });
      }
    }

    const variantes = await this.reservas.ajustar(tx, diferencia.ajustes);
    const regla = actual.mayorista
      ? aReglaMayorista(await this.repositorio.buscarCatalogoMayorista(tx))
      : null;
    const cotizacion = await this.cotizar(tx, diferencia.nuevas, variantes, regla);
    cambiados.push(...cotizacion.cambiados);
    if (cambiados.length > 0) {
      throw new PrecioCambiadoException(cambiados);
    }

    const totalNuevo = totalCentavos + cotizacion.totalCentavos;
    if (
      actor.tipo === 'cliente' &&
      regla?.compraMinima &&
      totalNuevo < aCentavos(regla.compraMinima) &&
      totalNuevo < aCentavos(actual.total)
    ) {
      throw new BadRequestException(mensajeCompraMinima(regla.compraMinima));
    }

    return this.repositorio.aplicarEdicion(tx, bloqueado.id, {
      actualizar: conservadas,
      crear: cotizacion.detalles,
      borrar: diferencia.quitadas,
      total: new Prisma.Decimal(totalNuevo).div(100),
      nota: normalizarNota(solicitud.nota),
    });
  }

  async cancelarPedido<P>(
    numero: number,
    solicitud: SolicitudCancelarPedido,
    actor: ActorPedido,
    mapear: (pedido: PedidoGestion) => P,
  ): Promise<P> {
    const motivo = normalizarNota(solicitud.motivo);
    if (actor.tipo === 'empleado' && (motivo === null || motivo.length < 3)) {
      throw new BadRequestException(MENSAJE_MOTIVO_OBLIGATORIO);
    }
    const reservas = this.reservas;
    const repositorio = this.repositorio;
    let cancelado = false;
    const pedido = await repositorio.enTransaccion(async function (tx) {
      const bloqueado = verificarAcceso(
        await repositorio.bloquearPedido(tx, numero),
        actor,
        PERMISO_GESTION_TOTAL,
      );
      const actual = (await repositorio.buscarPedidoGestion(
        { id: bloqueado.id },
        tx,
      )) as PedidoGestion;
      if (bloqueado.estado === 'cancelado') {
        return actual;
      }
      if (bloqueado.estado === 'facturado') {
        throw new ConflictException(MENSAJE_FACTURADO_NO_CANCELABLE);
      }
      if (bloqueado.estado !== 'pendiente') {
        throw new ConflictException(MENSAJE_PEDIDO_NO_CANCELABLE);
      }
      if (!mismaVersion(actual.actualizadoEn, solicitud.versionEsperada)) {
        throw new VersionCambiadaException(mapear(actual));
      }
      await reservas.liberar(tx, actual.detalles);
      cancelado = true;
      return repositorio.cancelarPedido(tx, bloqueado.id, {
        motivo,
        canceladoPorId: actor.usuarioId,
        fecha: new Date(),
      });
    });
    if (cancelado) {
      this.avisos.pedidoCambiado(pedido);
    }
    return mapear(pedido);
  }

  async actorCliente(usuarioId: number): Promise<ActorPedido> {
    const cliente = exigirClienteActivo(await this.repositorio.buscarClienteDeUsuario(usuarioId));
    return { tipo: 'cliente', usuarioId, clienteId: cliente.id };
  }

  async editarMiPedido(
    numero: number,
    solicitud: SolicitudEditarPedido,
    usuarioId: number,
  ): Promise<DetallePedidoCliente> {
    return this.editarPedido(
      numero,
      solicitud,
      await this.actorCliente(usuarioId),
      aDetallePedidoCliente,
    );
  }

  async cancelarMiPedido(
    numero: number,
    solicitud: SolicitudCancelarPedido,
    usuarioId: number,
  ): Promise<DetallePedidoCliente> {
    return this.cancelarPedido(
      numero,
      solicitud,
      await this.actorCliente(usuarioId),
      aDetallePedidoCliente,
    );
  }

  editarPedidoEmpleado(
    numero: number,
    solicitud: SolicitudEditarPedido,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<DetallePedidoEmpleado> {
    return this.editarPedido(
      numero,
      solicitud,
      { tipo: 'empleado', usuarioId, permisos },
      aDetallePedidoEmpleado,
    );
  }

  cancelarPedidoEmpleado(
    numero: number,
    solicitud: SolicitudCancelarPedido,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<DetallePedidoEmpleado> {
    return this.cancelarPedido(
      numero,
      solicitud,
      { tipo: 'empleado', usuarioId, permisos },
      aDetallePedidoEmpleado,
    );
  }

  async obtenerPedidoEmpleado(
    numero: number,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<DetallePedidoEmpleado> {
    const pedido = await this.repositorio.buscarPedidoGestion({ numero });
    verificarAcceso(pedido, { tipo: 'empleado', usuarioId, permisos }, PERMISO_VER_TODOS);
    return aDetallePedidoEmpleado(pedido as PedidoGestion);
  }

  async listarMisPedidos(filtro: FiltroMisPedidos, usuarioId: number): Promise<PaginaMisPedidos> {
    const cliente = exigirClienteRegistrado(
      await this.repositorio.buscarClienteDeUsuario(usuarioId),
    );
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_MIS_PEDIDOS;
    const [pedidos, total] = await this.repositorio.listarPedidosCliente({
      clienteId: cliente.id,
      estado: filtro.estado,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    const unidadesPorPedido = await this.unidadesPorPedido(pedidos);
    return {
      pedidos: pedidos.map(function (pedido) {
        return aResumenPedidoCliente(pedido, unidadesPorPedido.get(pedido.id) ?? 0);
      }),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async resumenPedidosEmpleado(
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<ResumenPedidosPendientes> {
    const pendientes = await this.repositorio.contarPendientes(
      tienePermiso(permisos, PERMISO_VER_TODOS) ? null : usuarioId,
    );
    return { pendientes };
  }

  async listarPedidosEmpleado(
    filtro: FiltroPedidosEmpleado,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<PaginaPedidosEmpleado> {
    const fecha = rangoFechas(filtro.desde, filtro.hasta);
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_PEDIDOS;
    const [pedidos, total] = await this.repositorio.listarPedidosEmpleado({
      estado: filtro.estado,
      clienteId: filtro.clienteId,
      creadoPorId: tienePermiso(permisos, PERMISO_VER_TODOS) ? undefined : usuarioId,
      fecha,
      saltar: (pagina - 1) * porPagina,
      tomar: porPagina,
    });
    const unidadesPorPedido = await this.unidadesPorPedido(pedidos);
    return {
      pedidos: pedidos.map(function (pedido) {
        return aResumenPedidoEmpleado(pedido, unidadesPorPedido.get(pedido.id) ?? 0);
      }),
      total,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(total / porPagina),
    };
  }

  async buscarClientesPedidos(
    filtro: BusquedaClientesPedidos,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<ClienteFiltroPedidos[]> {
    const filas = await this.repositorio.buscarClientesConPedidos(
      filtro.busqueda?.trim() || null,
      tienePermiso(permisos, PERMISO_VER_TODOS) ? null : usuarioId,
    );
    return [...filas]
      .sort(function (a, b) {
        return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
      })
      .slice(0, MAXIMO_CLIENTES_FILTRO_PEDIDOS);
  }

  async obtenerClientePedidos(
    id: number,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<ClienteFiltroPedidos> {
    const cliente =
      id >= 1 && id <= MAXIMO_ID
        ? await this.repositorio.buscarClienteConPedidos(
            id,
            tienePermiso(permisos, PERMISO_VER_TODOS) ? null : usuarioId,
          )
        : null;
    if (!cliente) {
      throw new NotFoundException(MENSAJE_CLIENTE_INEXISTENTE);
    }
    return cliente;
  }

  private async unidadesPorPedido(pedidos: { id: number }[]): Promise<Map<number, number>> {
    if (pedidos.length === 0) {
      return new Map();
    }
    const unidades = await this.repositorio.sumarUnidades(
      pedidos.map(function (pedido) {
        return pedido.id;
      }),
    );
    return new Map(
      unidades.map(function (fila) {
        return [fila.pedidoId, fila.unidades] as const;
      }),
    );
  }

  async obtenerMiPedido(numero: number, usuarioId: number): Promise<DetallePedidoCliente> {
    const cliente = exigirClienteRegistrado(
      await this.repositorio.buscarClienteDeUsuario(usuarioId),
    );
    const pedido = await this.repositorio.buscarPedidoCliente(numero, cliente.id);
    if (!pedido) {
      throw new NotFoundException(MENSAJE_PEDIDO_INEXISTENTE);
    }
    const detalle = aDetallePedidoCliente(pedido);
    return {
      ...detalle,
      planCuotas:
        detalle.factura && pedido.factura ? aPlanCuotasConEstado(pedido.factura, new Date()) : null,
    };
  }
}
