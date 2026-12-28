import { Injectable } from '@nestjs/common';
import type { Categoria } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { condicionVisible } from '../catalogo/catalogo.repository';

@Injectable()
export class EnlacesTiendaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async subdominio(empresaId: number): Promise<string> {
    const empresa = await this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUniqueOrThrow({
        where: { id: empresaId },
        select: { subdominio: true },
      });
    });
    return empresa.subdominio;
  }

  categoriasPublicadas(ahora: Date): Promise<Categoria[]> {
    return this.prisma.enEmpresa(function (tx) {
      return tx.categoria.findMany({
        where: { productos: { some: condicionVisible(ahora) } },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
      });
    });
  }
}
