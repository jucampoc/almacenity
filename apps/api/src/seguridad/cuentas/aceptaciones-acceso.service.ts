import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { AceptacionesAcceso, TextoLegal } from '@almacenity/tipos';
import {
  AceptacionesAccesoRepository,
  exigirRecibidas,
  type CuentaConAceptaciones,
} from './aceptaciones-acceso.repository';
import { MENSAJE_ACCESO_SIN_TEXTOS } from './mensajes-cuentas';
import { TextosLegalesService } from './textos-legales';

@Injectable()
export class AceptacionesAccesoService {
  constructor(
    private readonly textosLegales: TextosLegalesService,
    private readonly repositorio: AceptacionesAccesoRepository,
  ) {}

  exigirTextos(): TextoLegal[] {
    const textos = this.textosLegales.textos;
    if (!textos) {
      if (this.textosLegales.permitePruebasSinTextos) {
        return [];
      }
      throw new ServiceUnavailableException(MENSAJE_ACCESO_SIN_TEXTOS);
    }
    return textos;
  }

  pendientes(cuenta: CuentaConAceptaciones): Promise<TextoLegal[]> {
    return this.repositorio.pendientes(cuenta, this.exigirTextos());
  }

  async exigir(cuenta: CuentaConAceptaciones, recibidas?: AceptacionesAcceso): Promise<void> {
    exigirRecibidas(await this.pendientes(cuenta), recibidas);
  }
}
