import { Injectable } from '@nestjs/common';
import type { SolicitudCatalogoMayorista } from '@almacenity/tipos';
import type { CatalogoMayorista, Prisma } from '../../generated/prisma/client';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../../prisma/prisma.service';

export function leerCatalogoMayorista(
  tx: Prisma.TransactionClient,
  empresaId: number,
): Promise<CatalogoMayorista | null> {
  return tx.catalogoMayorista.findUnique({ where: { empresaId } });
}

@Injectable()
export class MayoristaRepository {
  constructor(private readonly prisma: PrismaService) {}

  publico(empresaId: number): Promise<CatalogoMayorista | null> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, function (tx) {
      return leerCatalogoMayorista(tx, empresaId);
    });
  }

  propio(empresaId: number): Promise<CatalogoMayorista | null> {
    return this.prisma.enEmpresa(function (tx) {
      return leerCatalogoMayorista(tx, empresaId);
    });
  }

  contarProductosConPrecio(empresaId: number): Promise<number> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.count({
        where: { empresaId, activo: true, precioMayorista: { not: null } },
      });
    });
  }

  guardar(
    empresaId: number,
    codigoInicial: string,
    datos: SolicitudCatalogoMayorista,
  ): Promise<CatalogoMayorista> {
    const valores = {
      activo: datos.activo,
      descuentoPorcentaje: datos.descuentoPorcentaje,
      compraMinima: datos.compraMinima,
    };
    return this.prisma.enEmpresa(function (tx) {
      return tx.catalogoMayorista.upsert({
        where: { empresaId },
        create: { empresaId, codigo: codigoInicial, ...valores },
        update: valores,
      });
    });
  }

  cambiarCodigo(empresaId: number, codigo: string): Promise<CatalogoMayorista> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.catalogoMayorista.upsert({
        where: { empresaId },
        create: { empresaId, codigo },
        update: { codigo },
      });
    });
  }

  precioDeProducto(
    empresaId: number,
    id: number,
  ): Promise<{ precioMayorista: Prisma.Decimal | null } | null> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.producto.findFirst({
        where: { id, empresaId },
        select: { precioMayorista: true },
      });
    });
  }

  async guardarPrecio(
    empresaId: number,
    id: number,
    precioMayorista: number | null,
  ): Promise<boolean> {
    const { count } = await this.prisma.enEmpresa(function (tx) {
      return tx.producto.updateMany({ where: { id, empresaId }, data: { precioMayorista } });
    });
    return count === 1;
  }
}
