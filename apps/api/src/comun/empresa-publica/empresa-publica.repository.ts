import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface EmpresaPublica {
  id: number;
  activa: boolean;
  estadoOperativo: string;
  whatsapp: string | null;
  codigoEmpresa: string | null;
}

@Injectable()
export class EmpresaPublicaRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarPorSubdominio(subdominio: string): Promise<EmpresaPublica | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { subdominio },
        select: {
          id: true,
          activa: true,
          estadoOperativo: true,
          whatsapp: true,
          codigoEmpresa: true,
        },
      });
    });
  }
}
