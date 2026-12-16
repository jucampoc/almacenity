import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EstadoDependencia, RespuestaDisponibilidad } from '@almacenity/tipos';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
} from '../../plataforma/limites/almacen-limites';
import { PrismaService } from '../../prisma/prisma.service';
import { leerEsperaLimites } from '../configuracion/esperas-postgresql';

export const VIGENCIA_DISPONIBILIDAD_MS = 1_000;
const CLAVE_DE_PRUEBA = 'salud:disponibilidad';
const VENTANA_DE_PRUEBA_MS = 1_000;

type Dependencia = 'baseDatos' | 'limites';

@Injectable()
export class SaludService {
  private readonly esperaMs: number;
  private readonly pendientes = new Map<Dependencia, Promise<EstadoDependencia>>();
  private reciente: { respuesta: Promise<RespuestaDisponibilidad>; hasta: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ALMACEN_LIMITES_PLATAFORMA) private readonly limites: AlmacenLimitesPlataforma,
    configuracion: ConfigService,
  ) {
    this.esperaMs = leerEsperaLimites(configuracion);
  }

  async disponibilidad(): Promise<RespuestaDisponibilidad> {
    const ahora = Date.now();
    if (!this.reciente || ahora >= this.reciente.hasta) {
      this.reciente = {
        respuesta: this.comprobar(),
        hasta: ahora + this.esperaMs + VIGENCIA_DISPONIBILIDAD_MS,
      };
      const actual = this.reciente;
      void actual.respuesta.then(function () {
        actual.hasta = Date.now() + VIGENCIA_DISPONIBILIDAD_MS;
      });
    }
    const respuesta = await this.reciente.respuesta;
    if (respuesta.estado === 'no_disponible') {
      throw new ServiceUnavailableException(respuesta);
    }
    return respuesta;
  }

  private async comprobar(): Promise<RespuestaDisponibilidad> {
    const { prisma, limites, esperaMs } = this;
    const [baseDatos, almacen] = await Promise.all([
      this.estadoDe('baseDatos', function () {
        return prisma.fueraDeEmpresa(
          'salud',
          function (cliente) {
            return cliente.$queryRaw`SELECT 1`;
          },
          esperaMs,
        );
      }),
      this.estadoDe('limites', function () {
        return limites.consultar([CLAVE_DE_PRUEBA], VENTANA_DE_PRUEBA_MS);
      }),
    ]);
    const disponible = baseDatos === 'disponible' && almacen === 'disponible';
    return {
      estado: disponible ? 'disponible' : 'no_disponible',
      dependencias: { baseDatos, limites: almacen },
    };
  }

  private async estadoDe(
    dependencia: Dependencia,
    operacion: () => Promise<unknown>,
  ): Promise<EstadoDependencia> {
    const pendientes = this.pendientes;
    if (!pendientes.has(dependencia)) {
      pendientes.set(
        dependencia,
        operacion()
          .then(
            function (): EstadoDependencia {
              return 'disponible';
            },
            function (): EstadoDependencia {
              return 'no_disponible';
            },
          )
          .finally(function () {
            pendientes.delete(dependencia);
          }),
      );
    }
    let plazo: NodeJS.Timeout | undefined;
    const esperaMs = this.esperaMs;
    const vencida = new Promise<EstadoDependencia>(function (resolver) {
      plazo = setTimeout(resolver, esperaMs, 'no_disponible');
    });
    try {
      return await Promise.race([
        pendientes.get(dependencia) as Promise<EstadoDependencia>,
        vencida,
      ]);
    } finally {
      clearTimeout(plazo);
    }
  }
}
