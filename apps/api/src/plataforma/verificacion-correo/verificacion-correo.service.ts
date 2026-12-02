import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  ConsumoVerificacionCorreoService,
  MENSAJE_VERIFICACION_NO_DISPONIBLE,
  type ResultadoConsumoVerificacion,
} from './consumo-verificacion-correo.service';

@Injectable()
export class VerificacionCorreoService {
  constructor(private readonly consumo: ConsumoVerificacionCorreoService) {}

  async verificar(token: string): Promise<ResultadoConsumoVerificacion> {
    try {
      return await this.consumo.consumir(token);
    } catch {
      throw new ServiceUnavailableException(MENSAJE_VERIFICACION_NO_DISPONIBLE);
    }
  }
}
