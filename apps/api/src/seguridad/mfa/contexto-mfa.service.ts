import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { EmpresaPublicaService } from '../../comun/empresa-publica/empresa-publica.service';
import { OrigenCentralService } from '../sesiones/origen-central.service';
import type { ContextoWebauthn } from './factores-mfa.service';
import { CABECERA_INGRESO, rpIdDe } from './reglas-mfa';

export interface PeticionMfa {
  hostname: string;
  metodoHttp: string;
  origen: unknown;
  ip: string;
  agente: unknown;
  cookies: string | undefined;
  token: unknown;
}

export function peticionMfaDe(peticion: Request): PeticionMfa {
  return {
    hostname: peticion.hostname,
    metodoHttp: peticion.method,
    origen: peticion.headers.origin,
    ip: peticion.ip ?? '',
    agente: peticion.headers['user-agent'],
    cookies: peticion.headers.cookie,
    token: peticion.headers[CABECERA_INGRESO],
  };
}

function hostDe(origen: string): string | null {
  try {
    return new URL(origen).hostname.toLowerCase();
  } catch {
    return null;
  }
}

@Injectable()
export class ContextoMfaService {
  private readonly dominio: string;

  constructor(
    private readonly origenes: OrigenCentralService,
    private readonly empresas: EmpresaPublicaService,
    configuracion: ConfigService,
  ) {
    this.dominio = (configuracion.get<string>('DOMINIO_PUBLICO') ?? '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
  }

  get origenCentral() {
    return this.origenes.origen;
  }

  esHostCentral(hostname: string): boolean {
    return this.origenes.esHostCentral(hostname);
  }

  esOrigenCentral(origen: unknown): boolean {
    return this.origenes.esOrigenPermitido(origen);
  }

  async esHostDeEmpresa(hostname: string, empresaId: number): Promise<boolean> {
    if (this.origenes.esHostCentral(hostname)) {
      return false;
    }
    try {
      return (await this.empresas.exigirPublica(hostname)).id === empresaId;
    } catch (error) {
      if (error instanceof NotFoundException) {
        return false;
      }
      throw error;
    }
  }

  webauthnCentral(): ContextoWebauthn | null {
    const origen = this.origenes.origen;
    const host = origen ? hostDe(origen.origen) : null;
    return origen && host ? { origen: origen.origen, rpId: rpIdDe(host, this.dominio) } : null;
  }

  webauthnHeredado(hostname: string, origen: unknown): ContextoWebauthn | null {
    if (typeof origen !== 'string') {
      return null;
    }
    const host = hostDe(origen);
    if (!host || host !== hostname.trim().toLowerCase()) {
      return null;
    }
    return { origen, rpId: rpIdDe(host, this.dominio) };
  }
}
