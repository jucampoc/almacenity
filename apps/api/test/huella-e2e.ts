import { ConfigService } from '@nestjs/config';
import { HuellasTelefono } from './../src/comun/clientes/huella-telefono';

export function huellaDe(empresaId: number, telefono: string): string {
  const { telefonoHmac } = new HuellasTelefono(new ConfigService()).calcular(empresaId, telefono);
  if (!telefonoHmac) {
    throw new Error('Las pruebas e2e necesitan RECHAZOS_TELEFONO_CLAVE');
  }
  return telefonoHmac;
}
