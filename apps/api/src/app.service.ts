import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';

export interface RespuestaSalud {
  estado: 'ok';
  baseDatos: 'conectada';
  fecha: string;
}

@Injectable()
export class AppService {
  constructor(private readonly prisma: PrismaService) {}

  async consultarSalud(): Promise<RespuestaSalud> {
    try {
      await this.prisma.fueraDeEmpresa('salud', function (cliente) {
        return cliente.$queryRaw`SELECT 1`;
      });
    } catch {
      throw new ServiceUnavailableException({ estado: 'error', baseDatos: 'desconectada' });
    }
    return { estado: 'ok', baseDatos: 'conectada', fecha: new Date().toISOString() };
  }
}
