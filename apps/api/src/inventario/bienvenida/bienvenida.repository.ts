import { Injectable } from '@nestjs/common';
import type { EnlaceBienvenida, SolicitudPaginaBienvenida } from '@almacenity/tipos';
import { COLOR_BIENVENIDA_PREDETERMINADO } from '@almacenity/tipos';
import type { Prisma } from '../../generated/prisma/client';
import { MOTIVO_RUTA_PUBLICA, PrismaService } from '../../prisma/prisma.service';

export interface BienvenidaGuardada extends SolicitudPaginaBienvenida {
  nombre: string;
  logoUrl: string | null;
}

async function leer(tx: Prisma.TransactionClient, empresaId: number): Promise<BienvenidaGuardada> {
  const empresa = await tx.empresa.findUniqueOrThrow({
    where: { id: empresaId },
    select: { nombre: true, paginaBienvenida: true },
  });
  const pagina = empresa.paginaBienvenida;
  return {
    nombre: empresa.nombre,
    logoUrl: pagina?.logoUrl ?? null,
    color: pagina?.color ?? COLOR_BIENVENIDA_PREDETERMINADO,
    mostrarCatalogo: pagina?.mostrarCatalogo ?? true,
    enlaces: (pagina?.enlaces ?? []) as unknown as EnlaceBienvenida[],
  };
}

@Injectable()
export class BienvenidaRepository {
  constructor(private readonly prisma: PrismaService) {}

  publica(empresaId: number): Promise<BienvenidaGuardada> {
    return this.prisma.enEmpresaPublica(MOTIVO_RUTA_PUBLICA, empresaId, function (tx) {
      return leer(tx, empresaId);
    });
  }

  propia(empresaId: number): Promise<BienvenidaGuardada> {
    return this.prisma.enEmpresa(function (tx) {
      return leer(tx, empresaId);
    });
  }

  guardar(empresaId: number, datos: SolicitudPaginaBienvenida): Promise<BienvenidaGuardada> {
    const valores = {
      color: datos.color,
      mostrarCatalogo: datos.mostrarCatalogo,
      enlaces: datos.enlaces as unknown as Prisma.InputJsonValue,
    };
    return this.prisma.enEmpresa(async function (tx) {
      await tx.paginaBienvenida.upsert({
        where: { empresaId },
        create: { empresaId, ...valores },
        update: valores,
      });
      return leer(tx, empresaId);
    });
  }

  cambiarLogo(empresaId: number, logoUrl: string | null): Promise<BienvenidaGuardada> {
    return this.prisma.enEmpresa(async function (tx) {
      await tx.paginaBienvenida.upsert({
        where: { empresaId },
        create: { empresaId, color: COLOR_BIENVENIDA_PREDETERMINADO, logoUrl },
        update: { logoUrl },
      });
      return leer(tx, empresaId);
    });
  }
}
