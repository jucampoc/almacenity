import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConfiguracionPublica } from '@almacenity/tipos';
import { EMPRESA_INICIAL_ID } from '../contexto/contexto-peticion';
import type { EmpresaPublica } from '../empresa-publica/empresa-publica.repository';
import { esEmpresaSuspendida } from '../suspension/empresa-suspendida';
import { estadoCompraCentral, urlEntradaCentral } from './compra-central';

const MINIMO_DIGITOS = 10;
const MAXIMO_DIGITOS = 15;

export function normalizarWhatsapp(valor: string | undefined): string | null {
  const digitos = (valor ?? '').replace(/\D/g, '');
  return digitos.length >= MINIMO_DIGITOS && digitos.length <= MAXIMO_DIGITOS ? digitos : null;
}

@Injectable()
export class ConfiguracionService {
  constructor(private readonly configuracion: ConfigService) {}

  obtenerPublica(
    empresa: Pick<EmpresaPublica, 'id' | 'whatsapp' | 'estadoOperativo' | 'codigoEmpresa'>,
  ): ConfiguracionPublica {
    const whatsapp =
      empresa.whatsapp ??
      (empresa.id === EMPRESA_INICIAL_ID
        ? this.configuracion.get<string>('WHATSAPP_BODEGA')
        : undefined);
    return {
      whatsappBodega: normalizarWhatsapp(whatsapp ?? undefined),
      comprasDisponibles: !esEmpresaSuspendida(empresa),
      compraCentral: estadoCompraCentral(this.configuracion, empresa),
      entradaCentral: urlEntradaCentral(this.configuracion, empresa.codigoEmpresa),
    };
  }
}
