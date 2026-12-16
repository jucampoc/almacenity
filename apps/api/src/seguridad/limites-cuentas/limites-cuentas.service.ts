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
import { MENSAJE_PLATAFORMA_NO_DISPONIBLE } from '../../plataforma/autenticacion/mensajes-plataforma';
import { disponible } from '../../plataforma/disponibilidad';
import {
  ALMACEN_LIMITES_PLATAFORMA,
  type AlmacenLimitesPlataforma,
} from '../../plataforma/limites/almacen-limites';
import { esperaRestanteMs } from '../../plataforma/limites/reglas-limites';
import { normalizarCorreoCuenta } from '../enlaces/vigencias-enlaces';
import {
  claveDeCuentas,
  FALLOS_POR_CUENTA,
  leerUmbral,
  OPERACIONES_DE_CAPACIDAD,
  OPERACIONES_LIMITADAS,
  variableDeLimite,
  VENTANA_FALLOS_CUENTAS_MS,
  type AmbitoConfigurable,
  type OperacionLimitada,
} from './reglas-limites-cuentas';

export interface IntentoCuenta {
  operacion: OperacionLimitada;
  ip: string;
  empresa: string;
  correo: string;
  soloVerificacion?: boolean;
}

interface Regla {
  clave: string;
  limite: number;
  progresiva: boolean;
}

export const MENSAJE_LIMITES_SIN_CONFIGURAR =
  'Esta operación no está disponible en este momento. Intenta de nuevo más tarde.';

export class DemasiadosIntentosCuenta extends HttpException {
  constructor(readonly segundos: number) {
    super(mensajeDemasiadosIntentos(segundos), HttpStatus.TOO_MANY_REQUESTS);
  }
}

type Umbrales = Record<OperacionLimitada, Record<AmbitoConfigurable, number | null>>;

function leerUmbrales(configuracion: ConfigService): Umbrales {
  const umbrales = {} as Umbrales;
  for (const operacion of OPERACIONES_LIMITADAS) {
    const ip = variableDeLimite(operacion, 'ip');
    const total = variableDeLimite(operacion, 'operacion');
    umbrales[operacion] = {
      ip: leerUmbral(ip, configuracion.get<string>(ip)),
      operacion: OPERACIONES_DE_CAPACIDAD.includes(operacion)
        ? leerUmbral(total, configuracion.get<string>(total))
        : null,
    };
  }
  return umbrales;
}

function clavesDe(reglas: Regla[]): string[] {
  return reglas.map(function (regla) {
    return regla.clave;
  });
}

@Injectable()
export class LimitesCuentasService {
  readonly umbrales: Umbrales;

  constructor(
    @Optional()
    @Inject(ALMACEN_LIMITES_PLATAFORMA)
    private readonly almacen: AlmacenLimitesPlataforma | null,
    configuracion: ConfigService,
  ) {
    this.umbrales = leerUmbrales(configuracion);
  }

  private exigirAlmacen(): AlmacenLimitesPlataforma {
    if (!this.almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.almacen;
  }

  private claveDeCuenta(intento: IntentoCuenta): string {
    return claveDeCuentas(
      intento.operacion,
      'cuenta',
      `${intento.empresa}:${normalizarCorreoCuenta(intento.correo)}`,
    );
  }

  private reglas(intento: IntentoCuenta): Regla[] {
    const umbrales = this.umbrales[intento.operacion];
    const deCapacidad = OPERACIONES_DE_CAPACIDAD.includes(intento.operacion);
    if (umbrales.ip === null || (deCapacidad && umbrales.operacion === null)) {
      throw new ServiceUnavailableException(MENSAJE_LIMITES_SIN_CONFIGURAR);
    }
    const reglas: Regla[] = [
      { clave: this.claveDeCuenta(intento), limite: FALLOS_POR_CUENTA, progresiva: true },
      {
        clave: claveDeCuentas(intento.operacion, 'ip', intento.ip),
        limite: umbrales.ip,
        progresiva: false,
      },
    ];
    if (umbrales.operacion !== null && !intento.soloVerificacion) {
      reglas.push({
        clave: claveDeCuentas(intento.operacion, 'operacion', intento.empresa),
        limite: umbrales.operacion,
        progresiva: false,
      });
    }
    return reglas;
  }

  async exigir(intento: IntentoCuenta): Promise<void> {
    const reglas = this.reglas(intento);
    const almacen = this.exigirAlmacen();
    const espera = await disponible(async function () {
      const { registros, ahora } = await almacen.consultar(
        clavesDe(reglas),
        VENTANA_FALLOS_CUENTAS_MS,
      );
      return Math.max(
        0,
        ...registros.map(function (registro, indice) {
          const regla = reglas[indice];
          return esperaRestanteMs(
            registro,
            regla.limite,
            VENTANA_FALLOS_CUENTAS_MS,
            regla.progresiva,
            ahora,
          );
        }),
      );
    });
    if (espera > 0) {
      throw new DemasiadosIntentosCuenta(Math.max(1, Math.ceil(espera / 1000)));
    }
  }

  async registrarFallo(intento: IntentoCuenta): Promise<void> {
    const reglas = this.reglas(intento);
    const almacen = this.exigirAlmacen();
    await disponible(function () {
      return almacen.registrarFallos(clavesDe(reglas), VENTANA_FALLOS_CUENTAS_MS);
    });
  }

  async registrarExito(intento: IntentoCuenta): Promise<void> {
    const almacen = this.exigirAlmacen();
    const clave = this.claveDeCuenta(intento);
    await disponible(function () {
      return almacen.borrar(clave);
    });
  }
}
