import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  Categoria,
  FiltroCatalogo,
  PaginaCatalogo,
  ProductoCatalogo,
  ProductoCatalogoDetalle,
  VarianteCarrito,
  VarianteCatalogo,
} from '@almacenity/tipos';
import {
  calcularPrecioFinal,
  calcularPrecioMayorista,
  descuentoEfectivo,
  porcentajeRebajado,
} from '@almacenity/tipos';
import { FotosPublicas } from '../../comun/almacenamiento/fotos-publicas';
import { aPorcentaje, calcularPrecioVigente } from '../inventario.service';
import { aNumero, type ReglaMayorista } from '../mayorista/reglas-mayorista';
import {
  CatalogoRepository,
  type CandidatoCatalogo,
  type ProductoPaginaCatalogo,
  type VarianteVisible,
} from './catalogo.repository';

export const POR_PAGINA_CATALOGO = 24;

const ORDEN_NATURAL = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

interface StockVariante {
  stockActual: number;
  stockReservado: number;
}

export function disponibleDe(variante: StockVariante): number {
  return Math.max(0, variante.stockActual - variante.stockReservado);
}

export function disponibleTotal(variantes: StockVariante[]): number {
  return variantes.reduce(function (total, variante) {
    return total + disponibleDe(variante);
  }, 0);
}

interface FotoConUrls {
  url?: string;
  urlMiniatura: string;
}

interface Ordenable {
  nombre: string;
  disponible: number;
}

interface ProductoConPrecios {
  precios: { precio: { toString(): string } | number; vigenteDesde: Date }[];
  descuentoPorcentaje: { toString(): string } | number | null;
  precioMayorista?: { toString(): string } | null;
}

export interface PreciosCatalogo {
  precio: number;
  precioNormal: number;
  descuentoPorcentaje: number | null;
}

export function preciosCatalogo(
  producto: ProductoConPrecios,
  ahora: Date,
  regla?: ReglaMayorista,
): PreciosCatalogo {
  const precioNormal = calcularPrecioVigente(producto.precios, ahora) as number;
  const descuento = descuentoEfectivo(aPorcentaje(producto.descuentoPorcentaje));
  if (regla) {
    const precio = calcularPrecioMayorista(precioNormal, descuento, {
      descuentoGeneral: regla.descuentoGeneral,
      precioMayorista: aNumero(producto.precioMayorista ?? null),
    });
    return { precio, precioNormal, descuentoPorcentaje: porcentajeRebajado(precioNormal, precio) };
  }
  return {
    precio: calcularPrecioFinal(precioNormal, descuento),
    precioNormal,
    descuentoPorcentaje: descuento,
  };
}

export function compararCatalogo(a: Ordenable, b: Ordenable): number {
  const agotadoA = a.disponible <= 0;
  const agotadoB = b.disponible <= 0;
  if (agotadoA !== agotadoB) {
    return agotadoA ? 1 : -1;
  }
  return ORDEN_NATURAL.compare(a.nombre, b.nombre);
}

function aProductoCatalogo(
  producto: ProductoPaginaCatalogo,
  ahora: Date,
  regla?: ReglaMayorista,
): ProductoCatalogo {
  const disponible = disponibleTotal(producto.variantes);
  const [principal] = producto.fotos;
  return {
    id: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    categoria: { id: producto.categoria.id, nombre: producto.categoria.nombre },
    ...preciosCatalogo(producto, ahora, regla),
    fotoPrincipal: principal ? { url: principal.url, urlMiniatura: principal.urlMiniatura } : null,
    disponible,
    agotado: disponible <= 0,
    varianteId: producto.manejaVariantes ? null : (producto.variantes[0]?.id ?? null),
  };
}

function aVarianteCarrito(
  variante: VarianteVisible,
  ahora: Date,
  regla?: ReglaMayorista,
): VarianteCarrito {
  const producto = variante.producto;
  const [foto] = producto.fotos;
  return {
    varianteId: variante.id,
    productoId: producto.id,
    codigo: producto.codigo,
    nombre: producto.nombre,
    variante: producto.manejaVariantes ? variante.nombre : null,
    codigoVariante: variante.codigo,
    ...preciosCatalogo(producto, ahora, regla),
    disponible: disponibleDe(variante),
    fotoMiniatura: foto ? foto.urlMiniatura : null,
  };
}

@Injectable()
export class CatalogoService {
  constructor(
    private readonly repositorio: CatalogoRepository,
    private readonly fotosPublicas: FotosPublicas,
  ) {}

  private fotosDeLaEmpresa<T extends FotoConUrls>(
    fotos: T[],
    empresaId: number,
    productoId: number,
  ): T[] {
    const fotosPublicas = this.fotosPublicas;
    return fotos.filter(function (foto) {
      return [foto.url, foto.urlMiniatura].every(function (url) {
        return (
          url === undefined || fotosPublicas.urlFotoProducto(url, empresaId, productoId) !== null
        );
      });
    });
  }

  async listarCategorias(empresaId: number): Promise<Categoria[]> {
    const categorias = await this.repositorio.listarCategoriasVisibles(empresaId, new Date());
    return categorias
      .map(function (categoria) {
        return { id: categoria.id, nombre: categoria.nombre };
      })
      .sort(function (a, b) {
        return ORDEN_NATURAL.compare(a.nombre, b.nombre);
      });
  }

  async listarProductos(
    empresaId: number,
    filtro: FiltroCatalogo,
    regla?: ReglaMayorista,
  ): Promise<PaginaCatalogo> {
    const ahora = new Date();
    const pagina = filtro.pagina ?? 1;
    const porPagina = filtro.porPagina ?? POR_PAGINA_CATALOGO;
    const candidatos = await this.repositorio.listarCandidatos(
      empresaId,
      { busqueda: filtro.busqueda, categoriaId: filtro.categoriaId },
      ahora,
    );
    const ordenados = candidatos
      .map(function (candidato: CandidatoCatalogo) {
        return {
          id: candidato.id,
          nombre: candidato.nombre,
          disponible: disponibleTotal(candidato.variantes),
        };
      })
      .filter(function (candidato) {
        return !filtro.soloDisponibles || candidato.disponible > 0;
      })
      .sort(compararCatalogo);
    const ids = ordenados.slice((pagina - 1) * porPagina, pagina * porPagina).map(function (item) {
      return item.id;
    });
    const productos =
      ids.length > 0 ? await this.repositorio.buscarPagina(empresaId, ids, ahora) : [];
    const fotosDeLaEmpresa = this.fotosDeLaEmpresa.bind(this);
    const porId = new Map(
      productos.map(function (producto) {
        const fotos = fotosDeLaEmpresa(producto.fotos, empresaId, producto.id);
        return [producto.id, aProductoCatalogo({ ...producto, fotos }, ahora, regla)] as const;
      }),
    );
    return {
      productos: ids
        .map(function (id) {
          return porId.get(id);
        })
        .filter(function (producto): producto is ProductoCatalogo {
          return producto !== undefined;
        }),
      total: ordenados.length,
      pagina,
      porPagina,
      totalPaginas: Math.ceil(ordenados.length / porPagina),
    };
  }

  async obtenerProducto(
    empresaId: number,
    id: number,
    regla?: ReglaMayorista,
  ): Promise<ProductoCatalogoDetalle> {
    const ahora = new Date();
    const producto = await this.repositorio.buscarDetalle(empresaId, id, ahora);
    if (!producto) {
      throw new NotFoundException('El producto no existe');
    }
    const fotos = this.fotosDeLaEmpresa(producto.fotos, empresaId, producto.id);
    const principal = fotos.find(function (foto) {
      return foto.principal;
    });
    const resumen = aProductoCatalogo(
      { ...producto, fotos: principal ? [principal] : [] },
      ahora,
      regla,
    );
    return {
      ...resumen,
      descripcion: producto.descripcion,
      fotos: fotos.map(function (foto) {
        return { url: foto.url, urlMiniatura: foto.urlMiniatura, varianteId: foto.varianteId };
      }),
      variantes: producto.variantes.map(function (variante): VarianteCatalogo {
        return {
          id: variante.id,
          nombre: producto.manejaVariantes ? variante.nombre : null,
          codigo: variante.codigo,
          disponible: disponibleDe(variante),
        };
      }),
    };
  }

  async listarVariantes(
    empresaId: number,
    ids: number[],
    regla?: ReglaMayorista,
  ): Promise<VarianteCarrito[]> {
    const ahora = new Date();
    const unicos = [...new Set(ids)];
    const variantes = await this.repositorio.buscarVariantesVisibles(empresaId, unicos, ahora);
    const fotosDeLaEmpresa = this.fotosDeLaEmpresa.bind(this);
    const porId = new Map(
      variantes.map(function (variante) {
        const producto = variante.producto;
        const fotos = fotosDeLaEmpresa(producto.fotos, empresaId, producto.id);
        return [
          variante.id,
          aVarianteCarrito({ ...variante, producto: { ...producto, fotos } }, ahora, regla),
        ] as const;
      }),
    );
    return unicos
      .map(function (id) {
        return porId.get(id);
      })
      .filter(function (variante): variante is VarianteCarrito {
        return variante !== undefined;
      });
  }
}
