import { Injectable, NotFoundException } from '@nestjs/common';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { ConfigService } from '@nestjs/config';
import {
  esHostDePlataforma,
  leerOrigenPlataforma,
  VARIABLE_ORIGEN_PLATAFORMA,
  type OrigenPlataforma,
} from './origen-plataforma';

@Injectable()
export class OrigenPlataformaService {
  readonly origen: OrigenPlataforma | null;

  constructor(configuracion: ConfigService) {
    this.origen = leerOrigenPlataforma(
      configuracion.get<string>(VARIABLE_ORIGEN_PLATAFORMA),
      configuracion.get<string>('NODE_ENV') === 'production',
    );
  }

  exigir(): OrigenPlataforma {
    if (!this.origen) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    return this.origen;
  }

  esHostReservado(host: string | undefined): boolean {
    return esHostDePlataforma(this.origen, host);
  }

  esOrigenPermitido(origen: unknown): boolean {
    return this.origen !== null && typeof origen === 'string' && origen === this.origen.origen;
  }
}
