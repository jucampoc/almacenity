import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AmbitoPlazo } from './correo-transaccional';

const MOTIVO = 'plazo-del-correo';

@Injectable()
export class PlazosCorreoRepository {
  constructor(private readonly prisma: PrismaService) {}

  async vigente(ambito: AmbitoPlazo): Promise<Date | null> {
    const [{ plazo }] = await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw<{ plazo: Date | null }[]>`
        SELECT public.plazo_correo_vigente(${ambito.huella}) AS plazo`;
    });
    return plazo;
  }

  async registrar(ambito: AmbitoPlazo, esperaMs: number): Promise<void> {
    await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw`
        SELECT public.registrar_plazo_correo(${ambito.tipo}, ${ambito.huella},
          ${esperaMs}::double precision)::text`;
    });
  }
}
