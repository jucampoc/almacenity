import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface PruebaSolicitada {
  resultado: 'solicitada' | 'sin_correo';
  correo: string | null;
  venceEn: Date | null;
}

export interface PruebaConfirmada {
  confirmadaEn: Date;
  confirmadaPor: string;
}

@Injectable()
export class CorreoCobrosRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async confirmada(ambito: string): Promise<PruebaConfirmada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<PruebaConfirmada[]>`
        SELECT "confirmada_en" AS "confirmadaEn", "operador" AS "confirmadaPor"
        FROM public.prueba_correo_confirmada(${ambito})`;
    });
    return filas[0] ?? null;
  }

  async solicitar(
    hashSesion: string,
    ambito: string,
    codigoHash: string,
  ): Promise<PruebaSolicitada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<PruebaSolicitada[]>`
        SELECT "resultado", "correo", "vence_en" AS "venceEn"
        FROM public.solicitar_prueba_correo(${hashSesion}, ${ambito}, ${codigoHash})`;
    });
    return filas[0] ?? null;
  }

  async confirmar(
    hashSesion: string,
    ambito: string,
    codigoHash: string,
  ): Promise<'confirmada' | 'incorrecta' | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<{ resultado: 'confirmada' | 'incorrecta' | null }[]>`
        SELECT public.confirmar_prueba_correo(${hashSesion}, ${ambito}, ${codigoHash})
          AS "resultado"`;
    });
    return filas[0]?.resultado ?? null;
  }
}
