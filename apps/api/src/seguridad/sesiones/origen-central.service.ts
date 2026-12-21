import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  esHostDePlataforma,
  leerOrigenPlataforma,
  MENSAJE_ORIGEN_PLATAFORMA_INSEGURO,
  type OrigenPlataforma,
} from '../../plataforma/autenticacion/origen-plataforma';
import {
  MENSAJE_ORIGEN_CENTRAL_INSEGURO,
  MENSAJE_ORIGEN_CENTRAL_INVALIDO,
} from './mensajes-sesiones';

export const VARIABLE_ORIGEN_CENTRAL = 'CENTRAL_ORIGEN';
export const ORIGEN_CENTRAL_DESARROLLO = 'http://localhost:5173';

export function valorOrigenCentral(configuracion: ConfigService): string | undefined {
  if (configuracion.get<string>('NODE_ENV') === 'development') {
    return ORIGEN_CENTRAL_DESARROLLO;
  }
  return configuracion.get<string>(VARIABLE_ORIGEN_CENTRAL);
}

export function leerOrigenCentral(
  valor: string | undefined,
  produccion: boolean,
): OrigenPlataforma | null {
  try {
    return leerOrigenPlataforma(valor, produccion);
  } catch (error) {
    if (error instanceof Error && error.message === MENSAJE_ORIGEN_PLATAFORMA_INSEGURO) {
      throw new Error(MENSAJE_ORIGEN_CENTRAL_INSEGURO, { cause: error });
    }
    throw new Error(MENSAJE_ORIGEN_CENTRAL_INVALIDO, { cause: error });
  }
}

@Injectable()
export class OrigenCentralService {
  readonly origen: OrigenPlataforma | null;

  constructor(configuracion: ConfigService) {
    this.origen = leerOrigenCentral(
      valorOrigenCentral(configuracion),
      configuracion.get<string>('NODE_ENV') === 'production',
    );
  }

  esHostCentral(host: string | undefined): boolean {
    return esHostDePlataforma(this.origen, host);
  }

  esOrigenPermitido(origen: unknown): boolean {
    return this.origen !== null && typeof origen === 'string' && origen === this.origen.origen;
  }
}
