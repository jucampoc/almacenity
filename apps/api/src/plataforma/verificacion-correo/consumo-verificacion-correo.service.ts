import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import { calcularHashToken, esFormatoDeToken } from './token-verificacion';

export const MENSAJE_VERIFICACION_NO_DISPONIBLE =
  'No se pudo verificar el correo en este momento. Intenta de nuevo más tarde.';

export interface ResultadoConsumoVerificacion {
  verificado: boolean;
}

export class ErrorVerificacionNoDisponible extends Error {
  constructor() {
    super(MENSAJE_VERIFICACION_NO_DISPONIBLE);
    this.name = 'ErrorVerificacionNoDisponible';
  }
}

const NO_VERIFICADO: ResultadoConsumoVerificacion = Object.freeze({ verificado: false });
const VERIFICADO: ResultadoConsumoVerificacion = Object.freeze({ verificado: true });

@Injectable()
export class ConsumoVerificacionCorreoService {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async consumir(token: unknown): Promise<ResultadoConsumoVerificacion> {
    if (typeof token !== 'string' || !esFormatoDeToken(token)) {
      return NO_VERIFICADO;
    }
    const hash = calcularHashToken(token);
    let filas: { verificado: boolean | null }[];
    try {
      filas = await this.conexion.ejecutar(function (cliente) {
        return cliente.$queryRaw<{ verificado: boolean | null }[]>`
          SELECT public.consumir_verificacion_correo_operador(${hash}) AS "verificado"`;
      });
    } catch {
      throw new ErrorVerificacionNoDisponible();
    }
    return filas[0]?.verificado === true ? VERIFICADO : NO_VERIFICADO;
  }
}
