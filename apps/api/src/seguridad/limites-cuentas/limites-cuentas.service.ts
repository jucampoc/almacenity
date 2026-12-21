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
import { CapacidadCorreoService } from '../capacidad-correo/capacidad-correo.service';
import { DeteccionAccesosService } from '../deteccion-accesos/deteccion-accesos.service';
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
  correo: string | null;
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

const LIMITE_PRUEBAS_DESARROLLO = 100_000;

function umbralConfigurado(
  configuracion: ConfigService,
  variable: string,
  desarrollo: boolean,
): number | null {
  return (
    leerUmbral(variable, configuracion.get<string>(variable)) ??
    (desarrollo ? LIMITE_PRUEBAS_DESARROLLO : null)
  );
}

function leerUmbrales(configuracion: ConfigService, desarrollo: boolean): Umbrales {
  const umbrales = {} as Umbrales;
  for (const operacion of OPERACIONES_LIMITADAS) {
    const ip = variableDeLimite(operacion, 'ip');
    const total = variableDeLimite(operacion, 'operacion');
    umbrales[operacion] = {
      ip: umbralConfigurado(configuracion, ip, desarrollo),
      operacion: OPERACIONES_DE_CAPACIDAD.includes(operacion)
        ? umbralConfigurado(configuracion, total, desarrollo)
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
    private readonly capacidad: CapacidadCorreoService,
    private readonly deteccion: DeteccionAccesosService,
  ) {
    this.umbrales = leerUmbrales(
      configuracion,
      configuracion.get<string>('NODE_ENV') === 'development',
    );
  }

  private exigirAlmacen(): AlmacenLimitesPlataforma {
    if (!this.almacen) {
      throw new ServiceUnavailableException(MENSAJE_PLATAFORMA_NO_DISPONIBLE);
    }
    return this.almacen;
  }

  private claveDeCuenta({ operacion, empresa, correo }: IntentoCuenta): string | null {
    return correo === null
      ? null
      : claveDeCuentas(operacion, 'cuenta', `${empresa}:${normalizarCorreoCuenta(correo)}`);
  }

  private reglas(intento: IntentoCuenta): Regla[] {
    const { ip } = this.umbrales[intento.operacion];
    if (ip === null) {
      throw new ServiceUnavailableException(MENSAJE_LIMITES_SIN_CONFIGURAR);
    }
    const reglas: Regla[] = [
      {
        clave: claveDeCuentas(intento.operacion, 'ip', intento.ip),
        limite: ip,
        progresiva: false,
      },
    ];
    const cuenta = this.claveDeCuenta(intento);
    if (cuenta !== null) {
      reglas.push({ clave: cuenta, limite: FALLOS_POR_CUENTA, progresiva: true });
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
      this.observar(intento, false);
      throw new DemasiadosIntentosCuenta(Math.max(1, Math.ceil(espera / 1000)));
    }
  }

  async registrarFallo(intento: IntentoCuenta): Promise<void> {
    const reglas = this.reglas(intento);
    const almacen = this.exigirAlmacen();
    const cuenta = this.claveDeCuenta(intento);
    const demas = clavesDe(reglas).filter(function (clave) {
      return clave !== cuenta;
    });
    const fallos = await disponible(async function () {
      await almacen.registrarFallos(demas, VENTANA_FALLOS_CUENTAS_MS);
      return cuenta === null ? 0 : (await almacen.contar(cuenta, VENTANA_FALLOS_CUENTAS_MS)).total;
    });
    this.observar(intento, fallos === FALLOS_POR_CUENTA);
  }

  async registrarSolicitud(
    intento: IntentoCuenta,
    enviaCorreo: boolean,
    destinatario = intento.correo,
  ): Promise<void> {
    const { operacion, empresa, ip } = intento;
    const limite = this.umbrales[operacion].operacion;
    if (limite === null || destinatario === null) {
      throw new ServiceUnavailableException(MENSAJE_LIMITES_SIN_CONFIGURAR);
    }
    await this.exigir(intento);
    await this.registrarFallo(intento);
    await this.capacidad.reservar({
      operacion,
      empresa,
      clave: claveDeCuentas(operacion, 'operacion', empresa),
      limite,
      ventanaMs: VENTANA_FALLOS_CUENTAS_MS,
      destinatario: normalizarCorreoCuenta(destinatario),
      origen: ip,
      admiteExcedente: true,
      enviaCorreo,
    });
  }

  private observar(intento: IntentoCuenta, bloqueada: boolean): void {
    const { operacion, ip, empresa, correo } = intento;
    if (correo === null || OPERACIONES_DE_CAPACIDAD.includes(operacion)) {
      return;
    }
    const identificador = normalizarCorreoCuenta(correo);
    this.deteccion.observar({ operacion, ip, empresa, identificador, bloqueada });
  }

  async registrarExito(intento: IntentoCuenta): Promise<void> {
    const almacen = this.exigirAlmacen();
    const clave = this.claveDeCuenta(intento);
    if (clave === null) {
      return;
    }
    await disponible(function () {
      return almacen.borrar(clave);
    });
  }
}
