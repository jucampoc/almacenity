import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  calcularPrecioFinal,
  NOMBRE_VARIANTE_UNICA,
  type Categoria,
  type CategoriaConConteo,
  type CuartoConCajas,
  type ErrorCategoriaConProductos,
  type ResultadoMoverProductos,
  type SolicitudMoverProductos,
  type SolicitudRenombrarCategoria,
  type EstadoPrecio,
  type FiltroProductos,
  type PrecioHistorial,
  type ProductoDetalle,
  type ProductoDetalleConCostos,
  type ProductoResumen,
  type SolicitudActualizarProducto,
  type SolicitudActualizarVariante,
  type SolicitudAsignarUbicacion,
  type SolicitudCrearCategoria,
  type SolicitudCrearProducto,
  type SolicitudGuardarCuarto,
  type SolicitudGuardarUbicacion,
  type SolicitudProgramarPrecio,
  type UbicacionConConteo,
  type VarianteConCosto,
  type VarianteResumen,
} from '@almacenity/tipos';
import { fechaEnZona, formatearFechaLarga, inicioDelDia } from '../comun/fechas/zona-horaria';
import { puedeVerCostos, tienePermiso } from '../comun/permisos/permisos';
import { violaLlaveForanea } from '../comun/prisma/llave-foranea';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import {
  Origen,
  Prisma,
  type Precio,
  type Producto,
  type Variante,
} from '../generated/prisma/client';
import {
  InventarioRepository,
  type CuartoConUbicaciones,
  type DatosUbicacion,
  type PrecioConUsuario,
  type ProductoConRelaciones,
  type UbicacionConProductos,
} from './inventario.repository';
import type { Transaccion } from './movimientos/movimientos.repository';
import { MovimientosService, type LineaMovimiento } from './movimientos/movimientos.service';
import { aFoto } from './mapeo-fotos';
import {
  normalizarTextoUbicacion,
  normalizarUbicacion,
  ordenarCuartos,
  ordenarUbicaciones,
} from './ubicaciones/ubicaciones';

const MENSAJE_CATEGORIA_INEXISTENTE = 'La categoría no existe';
const MENSAJE_CATEGORIA_REPETIDA = 'La categoría ya existe';
export const MENSAJE_DESTINO_IGUAL = 'La categoría de destino debe ser distinta de la de origen';
export const MENSAJE_DESTINO_INEXISTENTE = 'La categoría de destino no existe';
const CONFLICTOS_CATEGORIA = {
  'categorias.nombre': MENSAJE_CATEGORIA_REPETIDA,
  'categorias.nombre_minusculas': MENSAJE_CATEGORIA_REPETIDA,
};
const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export function mensajeCategoriaConProductos(productos: number): string {
  const texto = productos === 1 ? '1 producto' : `${productos} productos`;
  return `La categoría tiene ${texto}. Muévelos a otra categoría antes de eliminarla.`;
}

export class CategoriaConProductosException extends ConflictException {
  constructor(readonly productos: number) {
    const cuerpo: ErrorCategoriaConProductos = {
      statusCode: 409,
      message: mensajeCategoriaConProductos(productos),
      error: 'Conflict',
      productos,
    };
    super(cuerpo);
  }
}

function mismoNombre(a: string, b: string): boolean {
  return a.toLocaleLowerCase('es') === b.toLocaleLowerCase('es');
}
const MENSAJE_VARIANTE_REPETIDA = 'Un código de variante ya está registrado';
const MENSAJE_PRODUCTO_INEXISTENTE = 'El producto no existe';
export const MENSAJE_CUARTO_INEXISTENTE = 'El cuarto no existe';
export const MENSAJE_UBICACION_INEXISTENTE = 'La ubicación no existe';

export function mensajeCuartoRepetido(nombre: string): string {
  return `Ya existe el cuarto "${nombre}"`;
}

export function mensajeCajaRepetida(cuarto: string, caja: string): string {
  return `Ya existe la caja "${caja}" en el cuarto "${cuarto}"`;
}

function aCuartoConCajas(cuarto: CuartoConUbicaciones): CuartoConCajas {
  return { id: cuarto.id, nombre: cuarto.nombre, cajas: cuarto._count.ubicaciones };
}

function aUbicacionConConteo(ubicacion: UbicacionConProductos): UbicacionConConteo {
  return {
    id: ubicacion.id,
    cuarto: ubicacion.cuarto,
    caja: ubicacion.caja,
    productos: ubicacion._count.productos,
  };
}
const MENSAJE_SOLO_PROGRAMADOS = 'Solo se pueden cancelar precios programados';
export const MOTIVO_STOCK_INICIAL = 'Stock inicial';
export const MENSAJE_SIN_PERMISO_STOCK_INICIAL =
  'No tienes permiso para registrar stock inicial. Crea el producto con stock inicial en 0 o pide que registren la entrada.';
const PERMISO_REGISTRAR_MOVIMIENTOS = 'movimientos.registrar';

interface PrecioConFecha {
  precio: { toString(): string } | number;
  vigenteDesde: Date;
}

export function calcularPrecioVigente(precios: PrecioConFecha[], ahora: Date): number | null {
  let vigente: PrecioConFecha | null = null;
  for (const precio of precios) {
    if (precio.vigenteDesde <= ahora && (!vigente || precio.vigenteDesde > vigente.vigenteDesde)) {
      vigente = precio;
    }
  }
  return vigente ? Number(vigente.precio) : null;
}

export function aPorcentaje(valor: { toString(): string } | number | null): number | null {
  return valor === null ? null : Number(valor);
}

export function calcularPrecioFinalVigente(
  precios: PrecioConFecha[],
  descuento: { toString(): string } | number | null,
  ahora: Date,
): number | null {
  const normal = calcularPrecioVigente(precios, ahora);
  return normal === null ? null : calcularPrecioFinal(normal, aPorcentaje(descuento));
}

interface PrecioConId {
  id: number;
  vigenteDesde: Date;
}

export function calcularEstadosPrecios(
  precios: PrecioConId[],
  ahora: Date,
): Map<number, EstadoPrecio> {
  let vigente: PrecioConId | null = null;
  for (const precio of precios) {
    if (
      precio.vigenteDesde <= ahora &&
      (!vigente ||
        precio.vigenteDesde > vigente.vigenteDesde ||
        (precio.vigenteDesde.getTime() === vigente.vigenteDesde.getTime() &&
          precio.id > vigente.id))
    ) {
      vigente = precio;
    }
  }
  const estados = new Map<number, EstadoPrecio>();
  for (const precio of precios) {
    if (vigente && precio.id === vigente.id) {
      estados.set(precio.id, 'vigente');
    } else if (precio.vigenteDesde > ahora) {
      estados.set(precio.id, 'programado');
    } else {
      estados.set(precio.id, 'anterior');
    }
  }
  return estados;
}

function aPrecioHistorial(precio: PrecioConUsuario, estado: EstadoPrecio): PrecioHistorial {
  return {
    id: precio.id,
    precio: Number(precio.precio),
    vigenteDesde: precio.vigenteDesde.toISOString(),
    estado,
    usuario: { id: precio.usuario.id, nombre: precio.usuario.nombre },
    origen: precio.origen,
    creadoEn: precio.creadoEn.toISOString(),
  };
}

function aVariante(variante: Variante): VarianteResumen {
  return {
    id: variante.id,
    nombre: variante.nombre,
    codigo: variante.codigo,
    stockActual: variante.stockActual,
    stockReservado: variante.stockReservado,
    stockDisponible: variante.stockActual - variante.stockReservado,
    stockMinimo: variante.stockMinimo,
    activo: variante.activo,
  };
}

function aVarianteConCosto(variante: Variante): VarianteConCosto {
  return { ...aVariante(variante), costoPromedio: Number(variante.costoPromedio) };
}

function aVarianteSegunPermisos(
  variante: Variante,
  permisos: readonly string[],
): VarianteResumen | VarianteConCosto {
  return puedeVerCostos(permisos) ? aVarianteConCosto(variante) : aVariante(variante);
}

function aResumen(producto: ProductoConRelaciones, ahora: Date): ProductoResumen {
  const activas = producto.variantes.map(aVariante).filter(function (variante) {
    return variante.activo;
  });
  const principal = producto.fotos.find(function (foto) {
    return foto.principal;
  });
  return {
    id: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    categoria: { id: producto.categoria.id, nombre: producto.categoria.nombre },
    ubicacion: producto.ubicacion
      ? {
          id: producto.ubicacion.id,
          cuarto: producto.ubicacion.cuarto,
          caja: producto.ubicacion.caja,
        }
      : null,
    precioVigente: calcularPrecioVigente(producto.precios, ahora),
    descuentoPorcentaje: aPorcentaje(producto.descuentoPorcentaje),
    precioFinal: calcularPrecioFinalVigente(producto.precios, producto.descuentoPorcentaje, ahora),
    manejaVariantes: producto.manejaVariantes,
    activo: producto.activo,
    stockDisponibleTotal: activas.reduce(function (total, variante) {
      return total + variante.stockDisponible;
    }, 0),
    bajoMinimo: activas.some(function (variante) {
      return variante.stockDisponible < variante.stockMinimo;
    }),
    fotoPrincipal: principal ? { url: principal.url, urlMiniatura: principal.urlMiniatura } : null,
  };
}

function aDetalle(
  producto: ProductoConRelaciones,
  ahora: Date,
  programado: Precio | null,
  permisos: readonly string[],
): ProductoDetalle | ProductoDetalleConCostos {
  return {
    ...aResumen(producto, ahora),
    descripcion: producto.descripcion,
    precioProgramado: programado
      ? {
          id: programado.id,
          precio: Number(programado.precio),
          vigenteDesde: programado.vigenteDesde.toISOString(),
        }
      : null,
    variantes: producto.variantes.map(function (variante) {
      return aVarianteSegunPermisos(variante, permisos);
    }),
    fotos: producto.fotos.map(aFoto),
    creadoEn: producto.creadoEn.toISOString(),
  };
}

function normalizarCodigo(codigo: string): string {
  return codigo.trim().toUpperCase();
}

function validarVariantes(solicitud: SolicitudCrearProducto): void {
  const variantes = solicitud.variantes;
  if (!solicitud.manejaVariantes) {
    if (variantes.length !== 1) {
      throw new BadRequestException(
        'Un producto sin variantes debe tener exactamente una variante',
      );
    }
    if (variantes[0].nombre) {
      throw new BadRequestException(
        'La variante de un producto sin variantes no lleva nombre; se llama automáticamente "Única"',
      );
    }
    return;
  }
  if (variantes.length < 2) {
    throw new BadRequestException('Un producto con variantes debe tener al menos dos variantes');
  }
  const vistos = new Set<string>();
  for (const variante of variantes) {
    const nombre = variante.nombre?.trim();
    if (!nombre) {
      throw new BadRequestException('Cada variante debe tener un nombre');
    }
    const clave = nombre.toLowerCase();
    if (vistos.has(clave)) {
      throw new BadRequestException(`El nombre de variante "${nombre}" está repetido`);
    }
    vistos.add(clave);
  }
}

async function convertirConflicto<T>(
  operacion: Promise<T>,
  mensajes: Record<string, string>,
): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    const restriccion = restriccionUnica(error);
    for (const [clave, mensaje] of Object.entries(mensajes)) {
      const [tabla, campo] = clave.split('.');
      if (violaRestriccionUnica(restriccion, tabla, campo)) {
        throw new ConflictException(mensaje);
      }
    }
    throw error;
  }
}

async function resolverDatosUbicacion(
  repositorio: InventarioRepository,
  tx: Transaccion,
  solicitud: SolicitudGuardarUbicacion,
): Promise<DatosUbicacion> {
  const cuarto = await repositorio.buscarCuarto(tx, solicitud.cuartoId);
  if (!cuarto) {
    throw new NotFoundException(MENSAJE_CUARTO_INEXISTENTE);
  }
  return { cuarto: cuarto.nombre, caja: normalizarTextoUbicacion(solicitud.caja) };
}

@Injectable()
export class InventarioService {
  constructor(
    private readonly repositorio: InventarioRepository,
    private readonly movimientos: MovimientosService,
  ) {}

  async listarCategorias(): Promise<CategoriaConConteo[]> {
    const categorias = await this.repositorio.listarCategorias();
    return categorias
      .map(function (categoria) {
        return {
          id: categoria.id,
          nombre: categoria.nombre,
          productos: categoria.productos,
          productosActivos: categoria.productosActivos,
        };
      })
      .sort(function (a, b) {
        return ORDEN_NATURAL.compare(a.nombre, b.nombre) || a.id - b.id;
      });
  }

  async crearCategoria(solicitud: SolicitudCrearCategoria): Promise<Categoria> {
    const nombre = solicitud.nombre.trim();
    if (await this.repositorio.buscarCategoriaPorNombre(nombre)) {
      throw new ConflictException(MENSAJE_CATEGORIA_REPETIDA);
    }
    const categoria = await convertirConflicto(
      this.repositorio.crearCategoria(nombre),
      CONFLICTOS_CATEGORIA,
    );
    return { id: categoria.id, nombre: categoria.nombre };
  }

  async renombrarCategoria(id: number, solicitud: SolicitudRenombrarCategoria): Promise<Categoria> {
    const nombre = solicitud.nombre.trim();
    const actual = await this.repositorio.buscarCategoriaPorId(id);
    if (!actual) {
      throw new NotFoundException(MENSAJE_CATEGORIA_INEXISTENTE);
    }
    if (mismoNombre(actual.nombre, nombre)) {
      return { id: actual.id, nombre: actual.nombre };
    }
    const otra = await this.repositorio.buscarCategoriaPorNombre(nombre);
    if (otra && otra.id !== id) {
      throw new ConflictException(MENSAJE_CATEGORIA_REPETIDA);
    }
    const categoria = await convertirConflicto(
      this.repositorio.renombrarCategoria(id, nombre),
      CONFLICTOS_CATEGORIA,
    );
    return { id: categoria.id, nombre: categoria.nombre };
  }

  async moverProductos(
    origenId: number,
    solicitud: SolicitudMoverProductos,
  ): Promise<ResultadoMoverProductos> {
    const destinoId = solicitud.categoriaDestinoId;
    if (destinoId === origenId) {
      throw new BadRequestException(MENSAJE_DESTINO_IGUAL);
    }
    const repositorio = this.repositorio;
    const movidos = await repositorio.enTransaccion(async function (tx) {
      const existentes = await repositorio.bloquearCategorias(
        tx,
        [origenId, destinoId].sort(function (a, b) {
          return a - b;
        }),
      );
      if (!existentes.includes(origenId)) {
        throw new NotFoundException(MENSAJE_CATEGORIA_INEXISTENTE);
      }
      if (!existentes.includes(destinoId)) {
        throw new BadRequestException(MENSAJE_DESTINO_INEXISTENTE);
      }
      return repositorio.moverProductos(tx, origenId, destinoId);
    });
    return { movidos };
  }

  async eliminarCategoria(id: number): Promise<void> {
    const repositorio = this.repositorio;
    try {
      await repositorio.enTransaccion(async function (tx) {
        const existentes = await repositorio.bloquearCategorias(tx, [id]);
        if (existentes.length === 0) {
          throw new NotFoundException(MENSAJE_CATEGORIA_INEXISTENTE);
        }
        const productos = await repositorio.contarProductosDeCategoria(id, tx);
        if (productos > 0) {
          throw new CategoriaConProductosException(productos);
        }
        await repositorio.eliminarCategoria(tx, id);
      });
    } catch (error) {
      if (!violaLlaveForanea(error)) {
        throw error;
      }
      throw new CategoriaConProductosException(
        Math.max(1, await repositorio.contarProductosDeCategoria(id)),
      );
    }
  }

  async listarProductos(filtro: FiltroProductos): Promise<ProductoResumen[]> {
    if (filtro.ubicacionId !== undefined && filtro.sinUbicacion !== undefined) {
      throw new BadRequestException('Filtra por ubicacionId o por sinUbicacion, no por los dos');
    }
    const ahora = new Date();
    const productos = await this.repositorio.listarProductos(filtro, ahora);
    return productos.map(function (producto) {
      return aResumen(producto, ahora);
    });
  }

  async obtenerProducto(
    id: number,
    permisos: readonly string[],
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    const ahora = new Date();
    const [producto, programado] = await Promise.all([
      this.repositorio.buscarProductoPorId(id, ahora),
      this.repositorio.buscarPrecioProgramado(id, ahora),
    ]);
    if (!producto) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    return aDetalle(producto, ahora, programado, permisos);
  }

  async crearProducto(
    solicitud: SolicitudCrearProducto,
    usuarioId: number,
    permisos: readonly string[],
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    validarVariantes(solicitud);
    await this.verificarCategoria(solicitud.categoriaId);

    const codigo = normalizarCodigo(solicitud.codigo);
    if (await this.repositorio.buscarProductoPorCodigo(codigo)) {
      throw new ConflictException(`El código de producto ${codigo} ya está registrado`);
    }
    const variantes = solicitud.variantes.map(function (variante) {
      return {
        nombre: solicitud.manejaVariantes
          ? (variante.nombre as string).trim()
          : NOMBRE_VARIANTE_UNICA,
        codigo: variante.codigo ? normalizarCodigo(variante.codigo) : null,
        costo: variante.costo,
        stockMinimo: variante.stockMinimo,
      };
    });
    const codigosVariante = variantes
      .map(function (variante) {
        return variante.codigo;
      })
      .filter(function (codigoVariante): codigoVariante is string {
        return codigoVariante !== null;
      });
    const codigosVistos = new Set<string>();
    for (const codigoVariante of codigosVariante) {
      if (codigosVistos.has(codigoVariante)) {
        throw new BadRequestException(
          `El código de variante ${codigoVariante} está repetido en el formulario`,
        );
      }
      codigosVistos.add(codigoVariante);
    }
    if (codigosVariante.length > 0) {
      const existentes = await this.repositorio.buscarVariantesPorCodigos(codigosVariante);
      if (existentes.length > 0) {
        throw new ConflictException(
          `El código de variante ${existentes[0].codigo} ya está registrado`,
        );
      }
    }

    const ahora = new Date();
    const datos = {
      codigo,
      nombre: solicitud.nombre,
      descripcion: solicitud.descripcion ?? null,
      categoriaId: solicitud.categoriaId,
      manejaVariantes: solicitud.manejaVariantes,
      precio: solicitud.precio,
      descuentoPorcentaje: solicitud.descuentoPorcentaje ?? null,
      usuarioId,
      variantes,
    };
    const iniciales = solicitud.variantes.map(function (variante) {
      return variante.stockInicial ?? 0;
    });
    const conStockInicial = iniciales.some(function (cantidad) {
      return cantidad > 0;
    });
    if (conStockInicial && !tienePermiso(permisos, PERMISO_REGISTRAR_MOVIMIENTOS)) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISO_STOCK_INICIAL);
    }
    const repositorio = this.repositorio;
    const movimientos = this.movimientos;
    const producto = await convertirConflicto(
      repositorio.enTransaccion(async function (tx) {
        const creado = await repositorio.crearProducto(datos, ahora, tx);
        const lineas: LineaMovimiento[] = [];
        variantes.forEach(function (variante, indice) {
          const cantidad = iniciales[indice];
          if (cantidad <= 0) {
            return;
          }
          const fila = creado.variantes.find(function (existente) {
            return existente.nombre === variante.nombre;
          }) as Variante;
          lineas.push({
            varianteId: fila.id,
            tipo: 'entrada',
            cantidad,
            costoUnitario: variante.costo,
            motivo: MOTIVO_STOCK_INICIAL,
          });
        });
        if (lineas.length === 0) {
          return creado;
        }
        await movimientos.aplicarMovimientos(tx, lineas, { usuarioId, origen: Origen.persona });
        return (await repositorio.buscarProductoPorId(
          creado.id,
          ahora,
          tx,
        )) as ProductoConRelaciones;
      }),
      {
        'productos.codigo': `El código de producto ${codigo} ya está registrado`,
        'variantes.codigo': MENSAJE_VARIANTE_REPETIDA,
      },
    );
    return aDetalle(producto, ahora, null, permisos);
  }

  async actualizarProducto(
    id: number,
    solicitud: SolicitudActualizarProducto,
    permisos: readonly string[],
  ): Promise<ProductoDetalle | ProductoDetalleConCostos> {
    await this.obtenerProducto(id, permisos);
    if (solicitud.categoriaId !== undefined) {
      await this.verificarCategoria(solicitud.categoriaId);
    }
    await this.repositorio.actualizarProducto(id, {
      nombre: solicitud.nombre,
      descripcion: solicitud.descripcion,
      categoriaId: solicitud.categoriaId,
      activo: solicitud.activo,
      descuentoPorcentaje: solicitud.descuentoPorcentaje,
    });
    return this.obtenerProducto(id, permisos);
  }

  async listarPrecios(productoId: number): Promise<PrecioHistorial[]> {
    const ahora = new Date();
    if (!(await this.repositorio.buscarProductoExistente(productoId))) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    const precios = await this.repositorio.listarPrecios(productoId);
    const estados = calcularEstadosPrecios(precios, ahora);
    return precios.map(function (precio) {
      return aPrecioHistorial(precio, estados.get(precio.id) as EstadoPrecio);
    });
  }

  async programarPrecio(
    productoId: number,
    solicitud: SolicitudProgramarPrecio,
    usuarioId: number,
  ): Promise<PrecioHistorial> {
    const ahora = new Date();
    const producto = await this.repositorio.buscarProductoPorId(productoId, ahora);
    if (!producto) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    if (!producto.activo) {
      throw new BadRequestException(`El producto ${producto.nombre} está inactivo`);
    }
    const hoy = fechaEnZona(ahora);
    if (solicitud.vigenteDesde < hoy) {
      throw new BadRequestException('La fecha de inicio no puede ser anterior a hoy');
    }

    const esHoy = solicitud.vigenteDesde === hoy;
    const vigenteDesde = esHoy ? ahora : inicioDelDia(solicitud.vigenteDesde);
    const mensajeRepetido = `Ya hay un precio que inicia el ${formatearFechaLarga(vigenteDesde)}; cancélalo para programar otro`;
    if (esHoy) {
      const vigente = producto.precios[0];
      if (vigente && new Prisma.Decimal(solicitud.precio).equals(vigente.precio)) {
        throw new BadRequestException('El precio nuevo es igual al vigente');
      }
    } else if (await this.repositorio.buscarPrecioPorInicio(productoId, vigenteDesde)) {
      throw new ConflictException(mensajeRepetido);
    }

    const precio = await convertirConflicto(
      this.repositorio.crearPrecio({
        productoId,
        precio: solicitud.precio,
        vigenteDesde,
        usuarioId,
        origen: Origen.persona,
      }),
      { 'precios.producto_id_vigente_desde': mensajeRepetido },
    );
    return aPrecioHistorial(precio, vigenteDesde > ahora ? 'programado' : 'vigente');
  }

  async cancelarPrecio(productoId: number, precioId: number): Promise<void> {
    const ahora = new Date();
    const precio = await this.repositorio.buscarPrecio(precioId);
    if (!precio || precio.productoId !== productoId) {
      throw new NotFoundException('El precio no existe');
    }
    if (
      precio.vigenteDesde <= ahora ||
      !(await this.repositorio.eliminarPrecioProgramado(precioId, ahora))
    ) {
      throw new BadRequestException(MENSAJE_SOLO_PROGRAMADOS);
    }
  }

  async actualizarVariante(
    id: number,
    solicitud: SolicitudActualizarVariante,
    permisos: readonly string[],
  ): Promise<VarianteResumen | VarianteConCosto> {
    if (!(await this.repositorio.buscarVariante(id))) {
      throw new NotFoundException('La variante no existe');
    }
    return aVarianteSegunPermisos(
      await this.repositorio.actualizarStockMinimo(id, solicitud.stockMinimo),
      permisos,
    );
  }

  async listarUbicaciones(): Promise<UbicacionConConteo[]> {
    const ubicaciones = await this.repositorio.listarUbicaciones();
    return ordenarUbicaciones(ubicaciones.map(aUbicacionConConteo));
  }

  async listarCuartos(): Promise<CuartoConCajas[]> {
    return ordenarCuartos((await this.repositorio.listarCuartos()).map(aCuartoConCajas));
  }

  async crearCuarto(solicitud: SolicitudGuardarCuarto): Promise<CuartoConCajas> {
    const nombre = normalizarTextoUbicacion(solicitud.nombre);
    const repositorio = this.repositorio;
    const id = await repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearUbicaciones(tx);
      const existente = await repositorio.buscarCuartoPorNombre(tx, nombre);
      if (existente) {
        throw new ConflictException(mensajeCuartoRepetido(existente.nombre));
      }
      return (await repositorio.crearCuarto(tx, nombre)).id;
    });
    return this.obtenerCuarto(id);
  }

  async renombrarCuarto(id: number, solicitud: SolicitudGuardarCuarto): Promise<CuartoConCajas> {
    const nombre = normalizarTextoUbicacion(solicitud.nombre);
    const repositorio = this.repositorio;
    await repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearUbicaciones(tx);
      const cuarto = await repositorio.buscarCuarto(tx, id);
      if (!cuarto) {
        throw new NotFoundException(MENSAJE_CUARTO_INEXISTENTE);
      }
      const otro = await repositorio.buscarCuartoPorNombre(tx, nombre);
      if (otro && otro.id !== id) {
        throw new ConflictException(mensajeCuartoRepetido(otro.nombre));
      }
      if (cuarto.nombre !== nombre) {
        await repositorio.renombrarCuarto(tx, id, nombre);
      }
    });
    return this.obtenerCuarto(id);
  }

  async crearUbicacion(solicitud: SolicitudGuardarUbicacion): Promise<UbicacionConConteo> {
    const repositorio = this.repositorio;
    const id = await repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearUbicaciones(tx);
      const datos = await resolverDatosUbicacion(repositorio, tx, solicitud);
      const existente = await repositorio.buscarUbicacion(tx, datos);
      if (existente) {
        throw new ConflictException(mensajeCajaRepetida(existente.cuarto, existente.caja));
      }
      return (await repositorio.crearUbicacion(tx, datos)).id;
    });
    return this.obtenerUbicacion(id);
  }

  async editarUbicacion(
    id: number,
    solicitud: SolicitudGuardarUbicacion,
  ): Promise<UbicacionConConteo> {
    const repositorio = this.repositorio;
    await repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearUbicaciones(tx);
      const ubicacion = await repositorio.buscarUbicacionPorId(tx, id);
      if (!ubicacion) {
        throw new NotFoundException(MENSAJE_UBICACION_INEXISTENTE);
      }
      const datos = await resolverDatosUbicacion(repositorio, tx, solicitud);
      const otra = await repositorio.buscarUbicacion(tx, datos);
      if (otra && otra.id !== id) {
        throw new ConflictException(mensajeCajaRepetida(otra.cuarto, otra.caja));
      }
      if (ubicacion.cuarto !== datos.cuarto || ubicacion.caja !== datos.caja) {
        await repositorio.actualizarUbicacion(tx, id, datos);
      }
    });
    return this.obtenerUbicacion(id);
  }

  private async obtenerCuarto(id: number): Promise<CuartoConCajas> {
    const cuarto = await this.repositorio.buscarCuartoConUbicaciones(id);
    if (!cuarto) {
      throw new NotFoundException(MENSAJE_CUARTO_INEXISTENTE);
    }
    return aCuartoConCajas(cuarto);
  }

  private async obtenerUbicacion(id: number): Promise<UbicacionConConteo> {
    const ubicacion = await this.repositorio.buscarUbicacionConProductos(id);
    if (!ubicacion) {
      throw new NotFoundException(MENSAJE_UBICACION_INEXISTENTE);
    }
    return aUbicacionConConteo(ubicacion);
  }

  async asignarUbicacion(
    productoId: number,
    solicitud: SolicitudAsignarUbicacion,
  ): Promise<ProductoResumen> {
    const producto = await this.verificarProducto(productoId);
    const datos = normalizarUbicacion(solicitud);
    try {
      await this.asignarEnTransaccion(producto, datos);
    } catch (error) {
      if (!violaRestriccionUnica(restriccionUnica(error), 'ubicaciones', 'cuarto_caja')) {
        throw error;
      }
      await this.asignarEnTransaccion(producto, datos);
    }
    return this.obtenerResumen(productoId);
  }

  async quitarUbicacion(productoId: number): Promise<ProductoResumen> {
    const producto = await this.verificarProducto(productoId);
    if (producto.ubicacionId !== null) {
      await this.repositorio.quitarUbicacionProducto(productoId);
    }
    return this.obtenerResumen(productoId);
  }

  private asignarEnTransaccion(
    producto: Producto,
    datos: SolicitudAsignarUbicacion,
  ): Promise<void> {
    const repositorio = this.repositorio;
    return repositorio.enTransaccion(async function (tx) {
      await repositorio.bloquearUbicaciones(tx);
      const cuarto =
        (await repositorio.buscarCuartoPorNombre(tx, datos.cuarto)) ??
        (await repositorio.crearCuarto(tx, datos.cuarto));
      const ubicacion =
        (await repositorio.buscarUbicacion(tx, { cuarto: cuarto.nombre, caja: datos.caja })) ??
        (await repositorio.crearUbicacion(tx, { cuarto: cuarto.nombre, caja: datos.caja }));
      if (producto.ubicacionId !== ubicacion.id) {
        await repositorio.asignarUbicacionProducto(tx, producto.id, ubicacion.id);
      }
    });
  }

  private async verificarProducto(productoId: number): Promise<Producto> {
    const producto = await this.repositorio.buscarProductoExistente(productoId);
    if (!producto) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    return producto;
  }

  private async obtenerResumen(productoId: number): Promise<ProductoResumen> {
    const ahora = new Date();
    const producto = await this.repositorio.buscarProductoPorId(productoId, ahora);
    if (!producto) {
      throw new NotFoundException(MENSAJE_PRODUCTO_INEXISTENTE);
    }
    return aResumen(producto, ahora);
  }

  private async verificarCategoria(categoriaId: number): Promise<void> {
    if (!(await this.repositorio.buscarCategoriaPorId(categoriaId))) {
      throw new BadRequestException(MENSAJE_CATEGORIA_INEXISTENTE);
    }
  }
}
