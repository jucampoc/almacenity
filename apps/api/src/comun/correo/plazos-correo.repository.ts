import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AmbitoPlazo } from './correo-transaccional';

const MOTIVO = 'plazo-del-correo';

@Injectable()
export class PlazosCorreoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async restanteMs(ambito: AmbitoPlazo): Promise<number | null> {
    const [{ restante }] = await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw<{ restante: number | null }[]>`
        SELECT (extract(epoch FROM p.plazo - clock_timestamp()) * 1000)::float8 AS restante
        FROM (SELECT public.plazo_correo_vigente(${ambito.huella}) AS plazo OFFSET 0) p`;
    });
    return restante;
  }

  async registrar(ambito: AmbitoPlazo, esperaMs: number): Promise<void> {
    await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw`
        SELECT public.registrar_plazo_correo(${ambito.tipo}, ${ambito.huella},
          ${esperaMs}::double precision)::text`;
    });
  }
}
