import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConfiguracionPublica } from '@almacenity/tipos';

const MINIMO_DIGITOS = 10;
const MAXIMO_DIGITOS = 15;

export function normalizarWhatsapp(valor: string | undefined): string | null {
  const digitos = (valor ?? '').replace(/\D/g, '');
  return digitos.length >= MINIMO_DIGITOS && digitos.length <= MAXIMO_DIGITOS ? digitos : null;
}

@Injectable()
export class ConfiguracionService {
  constructor(private readonly configuracion: ConfigService) {}

  obtenerPublica(): ConfiguracionPublica {
    return {
      whatsappBodega: normalizarWhatsapp(this.configuracion.get<string>('WHATSAPP_BODEGA')),
    };
  }
}
