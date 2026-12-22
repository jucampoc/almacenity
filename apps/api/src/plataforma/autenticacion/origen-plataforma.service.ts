import { Injectable, NotFoundException } from '@nestjs/common';
import { MENSAJE_RECURSO_INEXISTENTE } from '../../comun/filtros/filtro-excepciones';
import { ConfigService } from '@nestjs/config';
import { OrigenCentralService } from '../../seguridad/sesiones/origen-central.service';
import {
  esHostDePlataforma,
  leerOrigenPlataforma,
  VARIABLE_ORIGEN_PLATAFORMA,
  type OrigenPlataforma,
} from './origen-plataforma';

@Injectable()
export class OrigenPlataformaService {
  readonly origen: OrigenPlataforma | null;

  constructor(
    configuracion: ConfigService,
    private readonly origenCentral: OrigenCentralService,
  ) {
    const configurado = leerOrigenPlataforma(
      configuracion.get<string>(VARIABLE_ORIGEN_PLATAFORMA),
      configuracion.get<string>('NODE_ENV') === 'production',
    );
    this.origen = this.origenCentral.origen ?? configurado;
  }

  exigir(): OrigenPlataforma {
    if (!this.origen || !this.origenCentral.origen) {
      throw new NotFoundException(MENSAJE_RECURSO_INEXISTENTE);
    }
    return this.origen;
  }

  esHostReservado(host: string | undefined): boolean {
    return this.origen !== null && esHostDePlataforma(this.origen, host);
  }

  esOrigenPermitido(origen: unknown): boolean {
    return this.origen !== null && typeof origen === 'string' && origen === this.origen.origen;
  }
}
