import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  NOMBRE_VARIANTE_UNICA,
  type Categoria,
  type FiltroProductos,
  type ProductoDetalle,
  type ProductoResumen,
  type SolicitudActualizarProducto,
  type SolicitudCrearCategoria,
  type SolicitudCrearProducto,
  type VarianteResumen,
} from '@almacenity/tipos';
import { restriccionUnica, violaRestriccionUnica } from '../comun/prisma/restriccion-unica';
import type { Variante } from '../generated/prisma/client';
import { InventarioRepository, type ProductoConRelaciones } from './inventario.repository';
import { aFoto } from './mapeo-fotos';

const MENSAJE_CATEGORIA_INEXISTENTE = 'La categoría no existe';
const MENSAJE_CATEGORIA_REPETIDA = 'La categoría ya existe';
const MENSAJE_VARIANTE_REPETIDA = 'Un código de variante ya está registrado';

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

function aVariante(variante: Variante): VarianteResumen {
  return {
    id: variante.id,
    nombre: variante.nombre,
    codigo: variante.codigo,
    stockActual: variante.stockActual,
    stockReservado: variante.stockReservado,
    stockDisponible: variante.stockActual - variante.stockReservado,
    stockMinimo: variante.stockMinimo,
    costoPromedio: Number(variante.costoPromedio),
    activo: variante.activo,
  };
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

function aDetalle(producto: ProductoConRelaciones, ahora: Date): ProductoDetalle {
  return {
    ...aResumen(producto, ahora),
    descripcion: producto.descripcion,
    variantes: producto.variantes.map(aVariante),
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

@Injectable()
export class InventarioService {
  constructor(private readonly repositorio: InventarioRepository) {}

  async listarCategorias(): Promise<Categoria[]> {
    const categorias = await this.repositorio.listarCategorias();
    return categorias.map(function (categoria) {
      return { id: categoria.id, nombre: categoria.nombre };
    });
  }

  async crearCategoria(solicitud: SolicitudCrearCategoria): Promise<Categoria> {
    const nombre = solicitud.nombre.trim();
    if (await this.repositorio.buscarCategoriaPorNombre(nombre)) {
      throw new ConflictException(MENSAJE_CATEGORIA_REPETIDA);
    }
    const categoria = await convertirConflicto(this.repositorio.crearCategoria(nombre), {
      'categorias.nombre': MENSAJE_CATEGORIA_REPETIDA,
    });
    return { id: categoria.id, nombre: categoria.nombre };
  }

  async listarProductos(filtro: FiltroProductos): Promise<ProductoResumen[]> {
    const ahora = new Date();
    const productos = await this.repositorio.listarProductos(filtro, ahora);
    return productos.map(function (producto) {
      return aResumen(producto, ahora);
    });
  }

  async obtenerProducto(id: number): Promise<ProductoDetalle> {
    const ahora = new Date();
    const producto = await this.repositorio.buscarProductoPorId(id, ahora);
    if (!producto) {
      throw new NotFoundException('El producto no existe');
    }
    return aDetalle(producto, ahora);
  }

  async crearProducto(
    solicitud: SolicitudCrearProducto,
    usuarioId: number,
  ): Promise<ProductoDetalle> {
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
    const producto = await convertirConflicto(
      this.repositorio.crearProducto(
        {
          codigo,
          nombre: solicitud.nombre,
          descripcion: solicitud.descripcion ?? null,
          categoriaId: solicitud.categoriaId,
          manejaVariantes: solicitud.manejaVariantes,
          precio: solicitud.precio,
          usuarioId,
          variantes,
        },
        ahora,
      ),
      {
        'productos.codigo': `El código de producto ${codigo} ya está registrado`,
        'variantes.codigo': MENSAJE_VARIANTE_REPETIDA,
      },
    );
    return aDetalle(producto, ahora);
  }

  async actualizarProducto(
    id: number,
    solicitud: SolicitudActualizarProducto,
  ): Promise<ProductoDetalle> {
    await this.obtenerProducto(id);
    if (solicitud.categoriaId !== undefined) {
      await this.verificarCategoria(solicitud.categoriaId);
    }
    await this.repositorio.actualizarProducto(id, {
      nombre: solicitud.nombre,
      descripcion: solicitud.descripcion,
      categoriaId: solicitud.categoriaId,
      activo: solicitud.activo,
    });
    return this.obtenerProducto(id);
  }

  private async verificarCategoria(categoriaId: number): Promise<void> {
    if (!(await this.repositorio.buscarCategoriaPorId(categoriaId))) {
      throw new BadRequestException(MENSAJE_CATEGORIA_INEXISTENTE);
    }
  }
}
