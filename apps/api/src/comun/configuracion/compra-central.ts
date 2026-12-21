import type { ConfigService } from '@nestjs/config';
import type { EstadoCompraCentral } from '@almacenity/tipos';
import type { EmpresaPublica } from '../empresa-publica/empresa-publica.repository';
import { esEmpresaSuspendida } from '../suspension/empresa-suspendida';
import { valorOrigenCentral } from '../../seguridad/sesiones/origen-central.service';

export const VARIABLES_COMPRA_CENTRAL = ['DOMINIO_PUBLICO', 'LIMITES_CUENTAS_INICIO_SESION_POR_IP'];

function configurada(configuracion: ConfigService, variable: string): boolean {
  return (configuracion.get<string>(variable) ?? '').trim() !== '';
}

export function dominioCentralConfigurado(configuracion: ConfigService): boolean {
  return (valorOrigenCentral(configuracion) ?? '').trim() !== '';
}

export function urlEntradaCentral(
  configuracion: ConfigService,
  codigoEmpresa: string | null,
): string | undefined {
  if (!dominioCentralConfigurado(configuracion)) {
    return undefined;
  }
  const url = new URL('/iniciar-sesion', valorOrigenCentral(configuracion)?.trim());
  if (codigoEmpresa !== null) {
    url.searchParams.set('empresa', codigoEmpresa);
  }
  return url.href;
}

export function estadoCompraCentral(
  configuracion: ConfigService,
  empresa: Pick<EmpresaPublica, 'estadoOperativo' | 'codigoEmpresa'>,
): EstadoCompraCentral {
  if (!dominioCentralConfigurado(configuracion)) {
    return 'no_configurada';
  }
  const completa =
    !esEmpresaSuspendida(empresa) &&
    empresa.codigoEmpresa !== null &&
    VARIABLES_COMPRA_CENTRAL.every(function (variable) {
      return configurada(configuracion, variable);
    });
  return completa ? 'disponible' : 'no_disponible';
}
