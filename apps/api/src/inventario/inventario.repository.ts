import { Injectable } from '@nestjs/common';
import type { FiltroProductos } from '@almacenity/tipos';
import {
  Categoria,
  Cuarto,
  Origen,
  Precio,
  Prisma,
  Producto,
  ProductoFoto,
  Ubicacion,
  Variante,
} from '../generated/prisma/client';
import { empresaExigida } from '../comun/contexto/contexto-peticion';
import { PrismaService } from '../prisma/prisma.service';
import type { Transaccion } from './movimientos/movimientos.repository';

function inclusionProducto(ahora: Date) {
  return {
    categoria: true,
    ubicacion: true,
    variantes: { orderBy: { id: 'asc' } },
    fotos: { orderBy: [{ principal: 'desc' }, { creadoEn: 'asc' }, { id: 'asc' }] },
    precios: {
      where: { vigenteDesde: { lte: ahora } },
      orderBy: [{ vigenteDesde: 'desc' }, { id: 'desc' }],
      take: 1,
    },
  } satisfies Prisma.ProductoInclude;
}

export type ProductoConRelaciones = Prisma.ProductoGetPayload<{
  include: ReturnType<typeof inclusionProducto>;
}>;

const inclusionPrecio = {
  usuario: { select: { id: true, nombre: true } },
} satisfies Prisma.PrecioInclude;

export type PrecioConUsuario = Prisma.PrecioGetPayload<{ include: typeof inclusionPrecio }>;

export interface CategoriaContada {
  id: number;
  nombre: string;
  productos: number;
  productosActivos: number;
}

export interface DatosPrecioNuevo {
  productoId: number;
  precio: number;
  vigenteDesde: Date;
  usuarioId: number;
  origen: Origen;
}

export interface UbicacionConProductos extends Ubicacion {
  _count: { productos: number };
}

export interface DatosUbicacion {
  cuarto: string;
  caja: string;
}

export interface CuartoConUbicaciones extends Cuarto {
  _count: { ubicaciones: number };
}

const CLAVE_BLOQUEO_UBICACIONES = 7302;

export interface DatosVarianteNueva {
  nombre: string;
  codigo: string | null;
  costo: number;
  stockMinimo: number;
}

export interface DatosProductoNuevo {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoriaId: number;
  manejaVariantes: boolean;
  precio: number;
  descuentoPorcentaje: number | null;
  usuarioId: number;
  variantes: DatosVarianteNueva[];
}

export interface DatosFotoNueva {
  productoId: number;
  varianteId: number | null;
  url: string;
  urlMiniatura: string;
  bytes: number;
  principal: boolean;
}

export interface ProductoParaFotos {
  id: number;
  variantes: { id: number }[];
  _count: { fotos: number };
}

export interface CambiosProducto {
  nombre?: string;
  descripcion?: string | null;
  categoriaId?: number;
  activo?: boolean;
  descuentoPorcentaje?: number | null;
}

@Injectable()
export class InventarioRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarCategorias(): Promise<CategoriaContada[]> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<CategoriaContada[]>`
      SELECT
        c.id,
        c.nombre,
        COUNT(p.id)::int AS productos,
        (COUNT(p.id) FILTER (WHERE p.activo))::int AS "productosActivos"
      FROM categorias c
      LEFT JOIN productos p ON p.empresa_id = c.empresa_id AND p.categoria_id = c.id
      WHERE c.empresa_id = ${empresaId}
      GROUP BY c.id, c.nombre`;
    });
  }

  renombrarCategoria(id: number, nombre: string): Promise<Categoria> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.categoria.update({ where: { id, empresaId: empresaExigida() }, data: { nombre } });
    });
  }

  async bloquearCategorias(tx: Transaccion, ids: number[]): Promise<number[]> {
    const filas = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM categorias
      WHERE empresa_id = ${empresaExigida()} AND id = ANY(${ids})
      ORDER BY id FOR UPDATE`;
    return filas.map(function (fila) {
      return fila.id;
    });
  }

  async moverProductos(tx: Transaccion, origenId: number, destinoId: number): Promise<number> {
    const resultado = await tx.producto.updateMany({
      where: { empresaId: empresaExigida(), categoriaId: origenId },
      data: { categoriaId: destinoId },
    });
    return resultado.count;
  }

  contarProductosDeCategoria(id: number, tx?: Transaccion): Promise<number> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.producto.count({ where: { empresaId: empresaExigida(), categoriaId: id } });
    });
  }

  async eliminarCategoria(tx: Transaccion, id: number): Promise<void> {
    await tx.categoria.delete({ where: { id, empresaId: empresaExigida() } });
  }

  buscarCategoriaPorId(id: number): Promise<Categoria | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.categoria.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  buscarCategoriaPorNombre(nombre: string): Promise<Categoria | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.categoria.findFirst({
        where: { empresaId: empresaExigida(), nombre: { equals: nombre, mode: 'insensitive' } },
      });
    });
  }

  crearCategoria(nombre: string): Promise<Categoria> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.categoria.create({ data: { empresaId: empresaExigida(), nombre } });
    });
  }

  listarProductos(filtro: FiltroProductos, ahora: Date): Promise<ProductoConRelaciones[]> {
    const busqueda = filtro.busqueda;
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findMany({
        where: {
          empresaId: empresaExigida(),
          categoriaId: filtro.categoriaId,
          activo: filtro.activo,
          ubicacionId: filtro.sinUbicacion ? null : filtro.ubicacionId,
          OR: busqueda
            ? [
                { nombre: { contains: busqueda, mode: 'insensitive' } },
                { codigo: { contains: busqueda, mode: 'insensitive' } },
                { variantes: { some: { codigo: { contains: busqueda, mode: 'insensitive' } } } },
              ]
            : undefined,
        },
        include: inclusionProducto(ahora),
        orderBy: { nombre: 'asc' },
      });
    });
  }

  buscarProductoPorId(
    id: number,
    ahora: Date,
    tx?: Transaccion,
  ): Promise<ProductoConRelaciones | null> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.producto.findUnique({
        where: { id, empresaId: empresaExigida() },
        include: inclusionProducto(ahora),
      });
    });
  }

  buscarProductoPorCodigo(codigo: string): Promise<Producto | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findFirst({ where: { empresaId: empresaExigida(), codigo } });
    });
  }

  buscarVariantesPorCodigos(codigos: string[]): Promise<Variante[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.variante.findMany({
        where: { empresaId: empresaExigida(), codigo: { in: codigos } },
      });
    });
  }

  crearProducto(
    datos: DatosProductoNuevo,
    ahora: Date,
    tx?: Transaccion,
  ): Promise<ProductoConRelaciones> {
    return this.prisma.conTransaccion(tx, async function (cliente) {
      return cliente.producto.create({
        data: {
          empresaId: empresaExigida(),
          codigo: datos.codigo,
          nombre: datos.nombre,
          descripcion: datos.descripcion,
          categoriaId: datos.categoriaId,
          manejaVariantes: datos.manejaVariantes,
          descuentoPorcentaje: datos.descuentoPorcentaje,
          variantes: {
            create: datos.variantes.map(function (variante) {
              return {
                nombre: variante.nombre,
                codigo: variante.codigo,
                stockMinimo: variante.stockMinimo,
                costoPromedio: variante.costo,
              };
            }),
          },
          precios: {
            create: {
              precio: datos.precio,
              vigenteDesde: ahora,
              usuarioId: datos.usuarioId,
              origen: Origen.persona,
            },
          },
        },
        include: inclusionProducto(ahora),
      });
    });
  }

  actualizarProducto(id: number, cambios: CambiosProducto): Promise<Producto> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.update({ where: { id, empresaId: empresaExigida() }, data: cambios });
    });
  }

  buscarProductoParaFotos(id: number): Promise<ProductoParaFotos | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findUnique({
        where: { id, empresaId: empresaExigida() },
        select: {
          id: true,
          variantes: { select: { id: true } },
          _count: { select: { fotos: true } },
        },
      });
    });
  }

  buscarFoto(id: number): Promise<ProductoFoto | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.productoFoto.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  crearFoto(datos: DatosFotoNueva): Promise<ProductoFoto> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.productoFoto.create({ data: { ...datos, empresaId: empresaExigida() } });
    });
  }

  marcarFotoPrincipal(productoId: number, fotoId: number): Promise<ProductoFoto> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(async function (tx) {
      await tx.productoFoto.updateMany({
        where: { empresaId, productoId, principal: true, id: { not: fotoId } },
        data: { principal: false },
      });
      return tx.productoFoto.update({
        where: { id: fotoId, empresaId },
        data: { principal: true },
      });
    });
  }

  eliminarFoto(foto: ProductoFoto): Promise<void> {
    const empresaId = empresaExigida();
    return this.prisma.enEmpresa(async function (tx) {
      await tx.productoFoto.delete({ where: { id: foto.id, empresaId } });
      if (!foto.principal) {
        return;
      }
      const siguiente = await tx.productoFoto.findFirst({
        where: { empresaId, productoId: foto.productoId },
        orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
      });
      if (siguiente) {
        await tx.productoFoto.update({
          where: { id: siguiente.id, empresaId },
          data: { principal: true },
        });
      }
    });
  }

  buscarProductoExistente(id: number): Promise<Producto | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  listarPrecios(productoId: number): Promise<PrecioConUsuario[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.precio.findMany({
        where: { empresaId: empresaExigida(), productoId },
        include: inclusionPrecio,
        orderBy: [{ vigenteDesde: 'desc' }, { id: 'desc' }],
      });
    });
  }

  buscarPrecioProgramado(productoId: number, ahora: Date): Promise<Precio | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.precio.findFirst({
        where: { empresaId: empresaExigida(), productoId, vigenteDesde: { gt: ahora } },
        orderBy: [{ vigenteDesde: 'asc' }, { id: 'asc' }],
      });
    });
  }

  buscarPrecioPorInicio(productoId: number, vigenteDesde: Date): Promise<Precio | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.precio.findFirst({
        where: { empresaId: empresaExigida(), productoId, vigenteDesde },
      });
    });
  }

  buscarPrecio(id: number): Promise<Precio | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.precio.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  crearPrecio(datos: DatosPrecioNuevo): Promise<PrecioConUsuario> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.precio.create({
        data: { ...datos, empresaId: empresaExigida() },
        include: inclusionPrecio,
      });
    });
  }

  async eliminarPrecioProgramado(id: number, ahora: Date): Promise<boolean> {
    const resultado = await this.prisma.enEmpresa(function (tx) {
      return tx.precio.deleteMany({
        where: { id, empresaId: empresaExigida(), vigenteDesde: { gt: ahora } },
      });
    });
    return resultado.count > 0;
  }

  buscarVariante(id: number): Promise<Variante | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.variante.findUnique({ where: { id, empresaId: empresaExigida() } });
    });
  }

  actualizarStockMinimo(id: number, stockMinimo: number): Promise<Variante> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.variante.update({
        where: { id, empresaId: empresaExigida() },
        data: { stockMinimo },
      });
    });
  }

  listarUbicaciones(): Promise<UbicacionConProductos[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.ubicacion.findMany({
        where: { empresaId: empresaExigida() },
        include: { _count: { select: { productos: { where: { activo: true } } } } },
      });
    });
  }

  enTransaccion<T>(operacion: (tx: Transaccion) => Promise<T>): Promise<T> {
    return this.prisma.enEmpresa(operacion);
  }

  buscarUbicacion(tx: Transaccion, datos: DatosUbicacion): Promise<Ubicacion | null> {
    return tx.ubicacion.findFirst({
      where: {
        empresaId: empresaExigida(),
        cuarto: { equals: datos.cuarto, mode: 'insensitive' },
        caja: { equals: datos.caja, mode: 'insensitive' },
      },
      orderBy: { id: 'asc' },
    });
  }

  crearUbicacion(tx: Transaccion, datos: DatosUbicacion): Promise<Ubicacion> {
    return tx.ubicacion.create({ data: { ...datos, empresaId: empresaExigida() } });
  }

  async bloquearUbicaciones(tx: Transaccion): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CLAVE_BLOQUEO_UBICACIONES}::int, ${empresaExigida()}::int)`;
  }

  listarCuartos(): Promise<CuartoConUbicaciones[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.cuarto.findMany({
        where: { empresaId: empresaExigida() },
        include: { _count: { select: { ubicaciones: true } } },
      });
    });
  }

  buscarCuartoConUbicaciones(id: number): Promise<CuartoConUbicaciones | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.cuarto.findUnique({
        where: { id, empresaId: empresaExigida() },
        include: { _count: { select: { ubicaciones: true } } },
      });
    });
  }

  buscarCuarto(tx: Transaccion, id: number): Promise<Cuarto | null> {
    return tx.cuarto.findUnique({ where: { id, empresaId: empresaExigida() } });
  }

  buscarCuartoPorNombre(tx: Transaccion, nombre: string): Promise<Cuarto | null> {
    return tx.cuarto.findFirst({
      where: { empresaId: empresaExigida(), nombre: { equals: nombre, mode: 'insensitive' } },
      orderBy: { id: 'asc' },
    });
  }

  crearCuarto(tx: Transaccion, nombre: string): Promise<Cuarto> {
    return tx.cuarto.create({ data: { empresaId: empresaExigida(), nombre } });
  }

  renombrarCuarto(tx: Transaccion, id: number, nombre: string): Promise<Cuarto> {
    return tx.cuarto.update({ where: { id, empresaId: empresaExigida() }, data: { nombre } });
  }

  buscarUbicacionPorId(tx: Transaccion, id: number): Promise<Ubicacion | null> {
    return tx.ubicacion.findUnique({ where: { id, empresaId: empresaExigida() } });
  }

  actualizarUbicacion(tx: Transaccion, id: number, datos: DatosUbicacion): Promise<Ubicacion> {
    return tx.ubicacion.update({ where: { id, empresaId: empresaExigida() }, data: datos });
  }

  buscarUbicacionConProductos(id: number): Promise<UbicacionConProductos | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.ubicacion.findUnique({
        where: { id, empresaId: empresaExigida() },
        include: { _count: { select: { productos: { where: { activo: true } } } } },
      });
    });
  }

  asignarUbicacionProducto(
    tx: Transaccion,
    productoId: number,
    ubicacionId: number,
  ): Promise<Producto> {
    return tx.producto.update({
      where: { id: productoId, empresaId: empresaExigida() },
      data: { ubicacionId },
    });
  }

  quitarUbicacionProducto(productoId: number): Promise<Producto> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.update({
        where: { id: productoId, empresaId: empresaExigida() },
        data: { ubicacionId: null },
      });
    });
  }
}
