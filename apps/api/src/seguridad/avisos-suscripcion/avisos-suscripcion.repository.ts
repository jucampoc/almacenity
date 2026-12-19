import { Injectable } from '@nestjs/common';
import type { AvisoSuscripcionPanel, TipoAvisoSuscripcion } from '@almacenity/tipos';
import { PrismaService } from '../../prisma/prisma.service';

const MOTIVO = 'avisos-de-suscripcion';

export interface AvisoSuscripcionTomado {
  id: number;
  identificador: string;
  intento: number;
  tipo: TipoAvisoSuscripcion;
  correo: string;
  empresa: string;
  periodoDesde: string;
  periodoHasta: string | null;
  graciaHasta: string;
  montoCop: number | null;
}

export type ResultadoIntento = 'enviado' | 'rechazado' | 'incierto';

@Injectable()
export class AvisosSuscripcionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async tomar(esperasSegundos: number[]): Promise<AvisoSuscripcionTomado | null> {
    const filas = await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw<AvisoSuscripcionTomado[]>`
        SELECT "id", "identificador"::text AS "identificador", "intento", "tipo",
               lower(btrim("correo")) AS "correo", "empresa",
               "periodo_desde"::text AS "periodoDesde", "periodo_hasta"::text AS "periodoHasta",
               "gracia_hasta"::text AS "graciaHasta", "monto_cop"::float8 AS "montoCop"
        FROM public.tomar_aviso_suscripcion(${esperasSegundos}::int[])`;
    });
    return filas[0] ?? null;
  }

  async delPanel(): Promise<AvisoSuscripcionPanel | null> {
    const filas = await this.prisma.enEmpresa(function (tx) {
      return tx.$queryRaw<AvisoSuscripcionPanel[]>`
        SELECT "tipo", "periodo_desde"::text AS "periodoDesde", "gracia_hasta"::text AS "graciaHasta"
        FROM public.aviso_suscripcion_panel()`;
    });
    return filas[0] ?? null;
  }

  async resolver(
    aviso: AvisoSuscripcionTomado,
    resultado: ResultadoIntento,
    esperaSegundos: number | null,
  ): Promise<void> {
    await this.prisma.fueraDeEmpresa(MOTIVO, function (cliente) {
      return cliente.$queryRaw`
        SELECT public.resolver_aviso_suscripcion(${aviso.id}::integer, ${aviso.intento}::integer,
          ${resultado}, ${esperaSegundos}::integer)`;
    });
  }
}
