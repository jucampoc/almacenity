import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { PropositoEnlaceCuenta } from '../../generated/prisma/client';
import { mensajeDemasiadosIntentos } from '../../comun/limites/guard-limites';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../../plataforma/autenticacion/mensajes-plataforma';
import { disponible } from '../../plataforma/disponibilidad';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
} from '../../plataforma/limites/almacen-limites';
import { esperaRestanteMs, leerLimite } from '../../plataforma/limites/reglas-limites';
import {
  CapacidadAgotada,
  CapacidadCorreoService,
} from '../capacidad-correo/capacidad-correo.service';
import {
  claveDeEnlaces,
  LIMITES_CONSUMO_ENLACE_POR_DEFECTO,
  LIMITES_EMISION_ENLACE_POR_DEFECTO,
  VARIABLES_CONSUMO_ENLACE,
  VARIABLES_EMISION_ENLACE,
  VENTANA_EMISIONES_ENLACE_MS,
  VENTANA_FALLOS_CONSUMO_ENLACE_MS,
  type AmbitoConsumoEnlace,
  type AmbitoEmisionEnlace,
} from './reglas-limites-enlaces';
import { normalizarCorreoCuenta } from './vigencias-enlaces';

export interface DatosEmisionEnlace {
  proposito: PropositoEnlaceCuenta;
  ip: string;
  empresaId: number;
  correo: string;
}

export type DatosCapacidadEnlace = Omit<DatosEmisionEnlace, 'ip'>;

export interface DatosConsumoEnlace {
  proposito: PropositoEnlaceCuenta;
  ip: string;
}

interface Regla {
  clave: string;
  limite: number;
}

export class DemasiadosIntentosEnlace extends HttpException {
  constructor(readonly segundos: number) {
    super(mensajeDemasiadosIntentos(segundos), HttpStatus.TOO_MANY_REQUESTS);
  }
}

function leerLimites<T extends string>(
  configuracion: ConfigService,
  variables: Record<T, string>,
  omisiones: Record<T, number>,
): Record<T, number> {
  const limites = {} as Record<T, number>;
  for (const ambito of Object.keys(variables) as T[]) {
    limites[ambito] = leerLimite(
      variables[ambito],
      configuracion.get<string>(variables[ambito]),
      omisiones[ambito],
    );
  }
  return limites;
}

function clavesDe(reglas: Regla[]): string[] {
  return reglas.map(function (regla) {
    return regla.clave;
  });
}

@Injectable()
export class LimitesEnlacesService {
  readonly limitesEmision: Record<AmbitoEmisionEnlace, number>;
  readonly limitesConsumo: Record<AmbitoConsumoEnlace, number>;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    configuracion: ConfigService,
    private readonly capacidad: CapacidadCorreoService,
  ) {
    this.limitesEmision = leerLimites(
      configuracion,
      VARIABLES_EMISION_ENLACE,
      LIMITES_EMISION_ENLACE_POR_DEFECTO,
    );
    this.limitesConsumo = leerLimites(
      configuracion,
      VARIABLES_CONSUMO_ENLACE,
      LIMITES_CONSUMO_ENLACE_POR_DEFECTO,
    );
  }

  private exigirAlmacen(): AlmacenLimitesPlataforma {
    if (!this.almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.almacen;
  }

  private reglasSolicitud(datos: DatosEmisionEnlace): Regla[] {
    const limites = this.limitesEmision;
    const correo = normalizarCorreoCuenta(datos.correo);
    return [
      { clave: claveDeEnlaces(datos.proposito, 'emision', 'ip', datos.ip), limite: limites.ip },
      {
        clave: claveDeEnlaces(datos.proposito, 'emision', 'cuenta', `${datos.empresaId}:${correo}`),
        limite: limites.cuenta,
      },
    ];
  }

  private reglasConsumo(datos: DatosConsumoEnlace): Regla[] {
    const limites = this.limitesConsumo;
    return [
      { clave: claveDeEnlaces(datos.proposito, 'consumo', 'ip', datos.ip), limite: limites.ip },
    ];
  }

  private async exigir(reglas: Regla[], ventanaMs: number): Promise<void> {
    const almacen = this.exigirAlmacen();
    const espera = await disponible(async function () {
      const { registros, ahora } = await almacen.consultar(clavesDe(reglas), ventanaMs);
      return Math.max(
        0,
        ...registros.map(function (registro, indice) {
          return esperaRestanteMs(registro, reglas[indice].limite, ventanaMs, false, ahora);
        }),
      );
    });
    if (espera > 0) {
      throw new DemasiadosIntentosEnlace(Math.max(1, Math.ceil(espera / 1000)));
    }
  }

  private async registrar(reglas: Regla[], ventanaMs: number): Promise<void> {
    const almacen = this.exigirAlmacen();
    await disponible(function () {
      return almacen.registrarFallos(clavesDe(reglas), ventanaMs);
    });
  }

  private async contarEmision(reglas: Regla[]): Promise<void> {
    await this.exigir(reglas, VENTANA_EMISIONES_ENLACE_MS);
    await this.registrar(reglas, VENTANA_EMISIONES_ENLACE_MS);
  }

  async registrarEmision(datos: DatosEmisionEnlace): Promise<void> {
    await this.registrarSolicitud(datos);
    await this.registrarCapacidad(datos);
  }

  registrarSolicitud(datos: DatosEmisionEnlace): Promise<void> {
    return this.contarEmision(this.reglasSolicitud(datos));
  }

  async registrarCapacidad({ proposito, empresaId, correo }: DatosCapacidadEnlace): Promise<void> {
    const empresa = String(empresaId);
    try {
      await this.capacidad.reservar({
        operacion: proposito,
        empresa,
        clave: claveDeEnlaces(proposito, 'emision', 'empresa', empresa),
        limite: this.limitesEmision.empresa,
        ventanaMs: VENTANA_EMISIONES_ENLACE_MS,
        destinatario: normalizarCorreoCuenta(correo),
        admiteExcedente: proposito === 'restablecimiento_contrasena',
        enviaCorreo: true,
      });
    } catch (error) {
      throw error instanceof CapacidadAgotada
        ? new DemasiadosIntentosEnlace(error.segundos)
        : error;
    }
  }

  exigirConsumo(datos: DatosConsumoEnlace): Promise<void> {
    return this.exigir(this.reglasConsumo(datos), VENTANA_FALLOS_CONSUMO_ENLACE_MS);
  }

  registrarFalloConsumo(datos: DatosConsumoEnlace): Promise<void> {
    return this.registrar(this.reglasConsumo(datos), VENTANA_FALLOS_CONSUMO_ENLACE_MS);
  }
}
