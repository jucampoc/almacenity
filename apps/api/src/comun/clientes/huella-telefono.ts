import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';

export const VARIABLE_CLAVE_RECHAZOS = 'RECHAZOS_TELEFONO_CLAVE';
export const VARIABLE_VERSION_CLAVE_RECHAZOS = 'RECHAZOS_TELEFONO_CLAVE_VERSION';
export const MENSAJE_CLAVE_RECHAZOS_INVALIDA =
  'RECHAZOS_TELEFONO_CLAVE debe ser una clave aleatoria de 32 bytes en base64 y RECHAZOS_TELEFONO_CLAVE_VERSION, un entero desde 1.';

const BYTES_CLAVE = 32;
const PATRON_VERSION = /^[1-9][0-9]{0,8}$/;

export interface HuellaTelefono {
  telefonoHmac: string | null;
  versionClave: number | null;
}

interface ClaveRechazos {
  clave: Buffer;
  version: number;
}

export function leerClaveRechazos(configuracion: ConfigService): ClaveRechazos | null {
  const texto = (configuracion.get<string>(VARIABLE_CLAVE_RECHAZOS) ?? '').trim();
  const version = (configuracion.get<string>(VARIABLE_VERSION_CLAVE_RECHAZOS) ?? '').trim();
  if (!texto && !version) {
    return null;
  }
  const clave = Buffer.from(texto, 'base64');
  if (
    clave.length !== BYTES_CLAVE ||
    clave.toString('base64') !== texto ||
    !PATRON_VERSION.test(version)
  ) {
    throw new Error(MENSAJE_CLAVE_RECHAZOS_INVALIDA);
  }
  return { clave, version: Number(version) };
}

export class HuellasTelefono {
  private readonly clave: ClaveRechazos | null;

  constructor(configuracion: ConfigService) {
    this.clave = leerClaveRechazos(configuracion);
  }

  calcular(empresaId: number, telefono: string): HuellaTelefono {
    if (!this.clave) {
      return { telefonoHmac: null, versionClave: null };
    }
    const { clave, version } = this.clave;
    const digitos = telefono.replace(/\D/g, '');
    return {
      telefonoHmac: createHmac('sha256', clave)
        .update(`rechazo-telefono:v${version}:empresa:${empresaId}:${digitos}`, 'utf8')
        .digest('hex'),
      versionClave: version,
    };
  }
}
