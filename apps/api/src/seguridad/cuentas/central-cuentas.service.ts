import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { leerCodigoDeCabecera } from '../sesiones/reglas-sesiones';
import { MENSAJE_ORIGEN_NO_PERMITIDO } from '../sesiones/mensajes-sesiones';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import { baseDeEnlaceCentral } from '../enlaces/mensajes-enlaces';
import { CuentasRepository, type EmpresaDeEnlace } from './cuentas.repository';

export const MENSAJE_ENLACES_NO_DISPONIBLES =
  'Los enlaces de cuenta no están disponibles: falta configurar la entrada central.';

export interface ContextoCentral {
  hostname: string;
  origen: unknown;
  ip: string;
  agente: unknown;
  cookies: string | undefined;
}

export function contextoCentralDe(peticion: Request): ContextoCentral {
  return {
    hostname: peticion.hostname,
    origen: peticion.headers.origin,
    ip: peticion.ip ?? '',
    agente: peticion.headers['user-agent'],
    cookies: peticion.headers.cookie,
  };
}

export function normalizarCodigoDeEnlace(codigo: string): string | null {
  return leerCodigoDeCabecera(codigo.trim().toLowerCase());
}

@Injectable()
export class CentralCuentasService {
  constructor(
    private readonly origenes: OrigenCentralService,
    private readonly repositorio: CuentasRepository,
  ) {}

  exigir(contexto: ContextoCentral): boolean {
    const origen = this.origenes.origen;
    if (!origen || !this.origenes.esHostCentral(contexto.hostname)) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    if (!this.origenes.esOrigenPermitido(contexto.origen)) {
      throw new ForbiddenException(MENSAJE_ORIGEN_NO_PERMITIDO);
    }
    return origen.seguro;
  }

  async empresa(codigo: string): Promise<EmpresaDeEnlace | null> {
    const normalizado = normalizarCodigoDeEnlace(codigo);
    if (!normalizado) {
      return null;
    }
    return (
      (await this.repositorio.buscarEmpresaOperativa(normalizado)) ??
      (await this.repositorio.buscarEmpresaOperativaPorIdentificador(normalizado))
    );
  }

  disponible(): boolean {
    return this.origenes.origen !== null;
  }

  baseEnlace(ruta: string, codigoEmpresa: string): string {
    const origen = this.origenes.origen;
    if (!origen) {
      throw new ServiceUnavailableException(MENSAJE_ENLACES_NO_DISPONIBLES);
    }
    return baseDeEnlaceCentral(origen.origen, ruta, codigoEmpresa);
  }
}
