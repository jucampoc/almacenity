import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

export interface EmpresaPublica {
  id: number;
  activa: boolean;
  whatsapp: string | null;
}

@Injectable()
export class EmpresaPublicaRepository {
  constructor(private readonly prisma: PrismaService) {}

  buscarPorIdentificador(identificador: string): Promise<EmpresaPublica | null> {
    return this.prisma.fueraDeEmpresa('resolucion-de-empresa', function (cliente) {
      return cliente.empresa.findUnique({
        where: { identificador },
        select: { id: true, activa: true, whatsapp: true },
      });
    });
  }
}
