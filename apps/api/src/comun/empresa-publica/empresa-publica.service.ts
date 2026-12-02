import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmpresaPublicaRepository, type EmpresaPublica } from './empresa-publica.repository';

export const MENSAJE_EMPRESA_INEXISTENTE = 'La empresa no existe';
export const MENSAJE_EMPRESA_LOCAL_EN_PRODUCCION =
  'EMPRESA_PUBLICA_LOCAL solo se admite fuera de producción. Quítala del entorno de producción.';

export const SIN_SUBDOMINIO: unique symbol = Symbol('sin-subdominio');

export type SubdominioDelHost = string | null | typeof SIN_SUBDOMINIO;

function normalizar(valor: string | undefined): string {
  return (valor ?? '').trim().toLowerCase().replace(/\.$/, '');
}

export function subdominioDelHost(host: string | undefined, dominio: string): SubdominioDelHost {
  const nombre = normalizar(host);
  if (!dominio || (nombre !== dominio && !nombre.endsWith(`.${dominio}`))) {
    return SIN_SUBDOMINIO;
  }
  const etiqueta = nombre.slice(0, Math.max(0, nombre.length - dominio.length - 1));
  return etiqueta.length > 0 && !etiqueta.includes('.') ? etiqueta : null;
}

@Injectable()
export class EmpresaPublicaService {
  private readonly dominio: string;
  private readonly empresaLocal: string;

  constructor(
    private readonly repositorio: EmpresaPublicaRepository,
    configuracion: ConfigService,
  ) {
    this.dominio = normalizar(configuracion.get<string>('DOMINIO_PUBLICO'));
    this.empresaLocal = normalizar(configuracion.get<string>('EMPRESA_PUBLICA_LOCAL'));
    if (this.empresaLocal && configuracion.get<string>('NODE_ENV') === 'production') {
      throw new Error(MENSAJE_EMPRESA_LOCAL_EN_PRODUCCION);
    }
  }

  async exigirPublica(host: string | undefined): Promise<EmpresaPublica> {
    const subdominio = subdominioDelHost(host, this.dominio);
    const buscado = subdominio === SIN_SUBDOMINIO ? this.empresaLocal : subdominio;
    const empresa = buscado ? await this.repositorio.buscarPorSubdominio(buscado) : null;
    if (!empresa || !empresa.activa) {
      throw new NotFoundException(MENSAJE_EMPRESA_INEXISTENTE);
    }
    return empresa;
  }

  exigeSubdominioPrivado(): Promise<boolean> {
    return this.repositorio.hayVariasEmpresas();
  }

  async empresaDelHostPrivado(
    host: string | undefined,
  ): Promise<number | null | typeof SIN_SUBDOMINIO> {
    const subdominio = subdominioDelHost(host, this.dominio);
    if (subdominio === SIN_SUBDOMINIO) {
      return SIN_SUBDOMINIO;
    }
    const empresa = subdominio ? await this.repositorio.buscarPorSubdominio(subdominio) : null;
    return empresa ? empresa.id : null;
  }
}
