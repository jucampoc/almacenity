import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mensajeDemasiadosIntentos } from '../../comun/limites/guard-limites';
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../autenticacion/mensajes-plataforma';
import { disponible } from '../disponibilidad';
import { ALMACEN_LIMITES_PLATAFORMA, type AlmacenLimitesPlataforma } from './almacen-limites';
import { esperaRestanteMs } from './reglas-limites';
import {
  claveDeInvitaciones,
  leerLimite,
  LIMITES_ACEPTACION_POR_DEFECTO,
  LIMITES_EMISION_POR_DEFECTO,
  VARIABLES_ACEPTACION,
  VARIABLES_EMISION,
  VENTANA_EMISIONES_INVITACION_MS,
  VENTANA_FALLOS_ACEPTACION_MS,
  type AmbitoAceptacion,
  type AmbitoEmision,
} from './reglas-limites-invitaciones';

export interface DatosEmision {
  ip: string;
  empresaId: number;
  telefono: string;
}

export interface DatosAceptacion extends DatosEmision {
  invitacion: string;
}

interface Regla {
  clave: string;
  limite: number;
}

export class DemasiadosIntentosInvitacion extends HttpException {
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

@Injectable()
export class LimitesInvitacionesService {
  readonly limitesEmision: Record<AmbitoEmision, number>;
  readonly limitesAceptacion: Record<AmbitoAceptacion, number>;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    configuracion: ConfigService,
  ) {
    this.limitesEmision = leerLimites(
      configuracion,
      VARIABLES_EMISION,
      LIMITES_EMISION_POR_DEFECTO,
    );
    this.limitesAceptacion = leerLimites(
      configuracion,
      VARIABLES_ACEPTACION,
      LIMITES_ACEPTACION_POR_DEFECTO,
    );
  }

  private exigirAlmacen(): AlmacenLimitesPlataforma {
    if (!this.almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.almacen;
  }

  private reglasEmision(datos: DatosEmision): Regla[] {
    const limites = this.limitesEmision;
    return [
      { clave: claveDeInvitaciones('emision', 'ip', datos.ip), limite: limites.ip },
      {
        clave: claveDeInvitaciones('emision', 'empresa', String(datos.empresaId)),
        limite: limites.empresa,
      },
      {
        clave: claveDeInvitaciones('emision', 'telefono', datos.telefono),
        limite: limites.telefono,
      },
    ];
  }

  private reglasAceptacion(datos: DatosAceptacion): Regla[] {
    const limites = this.limitesAceptacion;
    return [
      { clave: claveDeInvitaciones('aceptacion', 'ip', datos.ip), limite: limites.ip },
      {
        clave: claveDeInvitaciones('aceptacion', 'empresa', String(datos.empresaId)),
        limite: limites.empresa,
      },
      {
        clave: claveDeInvitaciones('aceptacion', 'telefono', datos.telefono),
        limite: limites.telefono,
      },
      {
        clave: claveDeInvitaciones('aceptacion', 'invitacion', datos.invitacion),
        limite: limites.invitacion,
      },
    ];
  }

  private async exigir(reglas: Regla[], ventanaMs: number): Promise<void> {
    const almacen = this.exigirAlmacen();
    const espera = await disponible(async function () {
      const registros = await Promise.all(
        reglas.map(function (regla) {
          return almacen.consultar(regla.clave, ventanaMs);
        }),
      );
      const ahora = almacen.ahora();
      return Math.max(
        0,
        ...registros.map(function (registro, indice) {
          return esperaRestanteMs(registro, reglas[indice].limite, ventanaMs, false, ahora);
        }),
      );
    });
    if (espera > 0) {
      throw new DemasiadosIntentosInvitacion(Math.max(1, Math.ceil(espera / 1000)));
    }
  }

  private async registrar(reglas: Regla[], ventanaMs: number): Promise<void> {
    const almacen = this.exigirAlmacen();
    await disponible(async function () {
      await Promise.all(
        reglas.map(function (regla) {
          return almacen.registrarFallo(regla.clave, ventanaMs);
        }),
      );
    });
  }

  async registrarEmision(datos: DatosEmision): Promise<void> {
    const reglas = this.reglasEmision(datos);
    await this.exigir(reglas, VENTANA_EMISIONES_INVITACION_MS);
    await this.registrar(reglas, VENTANA_EMISIONES_INVITACION_MS);
  }

  exigirAceptacion(datos: DatosAceptacion): Promise<void> {
    return this.exigir(this.reglasAceptacion(datos), VENTANA_FALLOS_ACEPTACION_MS);
  }

  registrarFalloAceptacion(datos: DatosAceptacion): Promise<void> {
    return this.registrar(this.reglasAceptacion(datos), VENTANA_FALLOS_ACEPTACION_MS);
  }
}
