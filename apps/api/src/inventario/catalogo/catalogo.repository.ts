import { Injectable } from '@nestjs/common';
import type { Categoria } from '../../generated/prisma/client';
import { Prisma } from '../../generated/prisma/client';
import { EMPRESA_INICIAL_ID } from '../../comun/contexto/contexto-peticion';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../../prisma/prisma.service';

export interface FiltroCandidatos {
  busqueda?: string;
  categoriaId?: number;
}

const STOCK_VARIANTE = {
  where: { activo: true },
  orderBy: { id: 'asc' },
  select: { id: true, nombre: true, codigo: true, stockActual: true, stockReservado: true },
} satisfies Prisma.Producto$variantesArgs;

function inclusionPagina(ahora: Date) {
  return {
    categoria: true,
    variantes: STOCK_VARIANTE,
    fotos: {
      where: { principal: true },
      take: 1,
      select: { url: true, urlMiniatura: true },
    },
    precios: {
      where: { vigenteDesde: { lte: ahora } },
      orderBy: [{ vigenteDesde: 'desc' }, { id: 'desc' }],
      take: 1,
    },
  } satisfies Prisma.ProductoInclude;
}

function inclusionDetalle(ahora: Date) {
  return {
    ...inclusionPagina(ahora),
    fotos: {
      where: { OR: [{ varianteId: null }, { variante: { activo: true } }] },
      orderBy: [{ principal: 'desc' }, { creadoEn: 'asc' }, { id: 'asc' }],
      select: { url: true, urlMiniatura: true, varianteId: true, principal: true },
    },
  } satisfies Prisma.ProductoInclude;
}

export type ProductoPaginaCatalogo = Prisma.ProductoGetPayload<{
  include: ReturnType<typeof inclusionPagina>;
}>;

export type ProductoDetalleCatalogo = Prisma.ProductoGetPayload<{
  include: ReturnType<typeof inclusionDetalle>;
}>;

export type CandidatoCatalogo = Prisma.ProductoGetPayload<{
  select: {
    id: true;
    nombre: true;
    variantes: { select: { stockActual: true; stockReservado: true } };
  };
}>;

export type VarianteVisible = Prisma.VarianteGetPayload<{
  select: ReturnType<typeof seleccionVarianteCarrito>;
}>;

function seleccionVarianteCarrito(ahora: Date) {
  return {
    id: true,
    nombre: true,
    codigo: true,
    stockActual: true,
    stockReservado: true,
    producto: {
      select: {
        id: true,
        codigo: true,
        nombre: true,
        manejaVariantes: true,
        descuentoPorcentaje: true,
        fotos: {
          where: { principal: true },
          take: 1,
          select: { urlMiniatura: true },
        },
        precios: {
          where: { vigenteDesde: { lte: ahora } },
          orderBy: [{ vigenteDesde: 'desc' }, { id: 'desc' }],
          take: 1,
        },
      },
    },
  } satisfies Prisma.VarianteSelect;
}

export function condicionVisible(ahora: Date): Prisma.ProductoWhereInput {
  return {
    activo: true,
    variantes: { some: { activo: true } },
    precios: { some: { vigenteDesde: { lte: ahora } } },
  };
}

@Injectable()
export class CatalogoRepository {
  constructor(private readonly prisma: PrismaService) {}

  listarCategoriasVisibles(ahora: Date): Promise<Categoria[]> {
    return this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      EMPRESA_INICIAL_ID,
      async function (tx) {
        return tx.categoria.findMany({
          where: { productos: { some: condicionVisible(ahora) } },
        });
      },
    );
  }

  listarCandidatos(filtro: FiltroCandidatos, ahora: Date): Promise<CandidatoCatalogo[]> {
    const busqueda = filtro.busqueda?.trim();
    return this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      EMPRESA_INICIAL_ID,
      async function (tx) {
        return tx.producto.findMany({
          where: {
            ...condicionVisible(ahora),
            categoriaId: filtro.categoriaId,
            OR: busqueda
              ? [
                  { nombre: { contains: busqueda, mode: 'insensitive' } },
                  { codigo: { contains: busqueda, mode: 'insensitive' } },
                  {
                    variantes: {
                      some: { activo: true, codigo: { contains: busqueda, mode: 'insensitive' } },
                    },
                  },
                ]
              : undefined,
          },
          select: {
            id: true,
            nombre: true,
            variantes: {
              where: { activo: true },
              select: { stockActual: true, stockReservado: true },
            },
          },
        });
      },
    );
  }

  buscarPagina(ids: number[], ahora: Date): Promise<ProductoPaginaCatalogo[]> {
    return this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      EMPRESA_INICIAL_ID,
      async function (tx) {
        return tx.producto.findMany({
          where: { id: { in: ids } },
          include: inclusionPagina(ahora),
        });
      },
    );
  }

  buscarDetalle(id: number, ahora: Date): Promise<ProductoDetalleCatalogo | null> {
    return this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      EMPRESA_INICIAL_ID,
      async function (tx) {
        return tx.producto.findFirst({
          where: { id, ...condicionVisible(ahora) },
          include: inclusionDetalle(ahora),
        });
      },
    );
  }

  buscarVariantesVisibles(ids: number[], ahora: Date): Promise<VarianteVisible[]> {
    return this.prisma.enEmpresaPublica(
      MOTIVO_RUTA_PUBLICA,
      EMPRESA_INICIAL_ID,
      async function (tx) {
        return tx.variante.findMany({
          where: { id: { in: ids }, activo: true, producto: condicionVisible(ahora) },
          select: seleccionVarianteCarrito(ahora),
        });
      },
    );
  }
}
