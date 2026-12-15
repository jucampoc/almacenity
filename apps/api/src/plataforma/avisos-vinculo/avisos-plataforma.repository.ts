import { Injectable } from '@nestjs/common';
import type { AvisoVinculo } from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface OrigenAvisos {
  correccionId?: number;
  reclamoId?: number;
}

export interface FilaAviso extends Omit<AvisoVinculo, 'proximoIntentoEn' | 'resueltoEn'> {
  proximoIntentoEn: Date | null;
  resueltoEn: Date | null;
}

export interface ReenvioRegistrado {
  resultado: 'registrada' | 'reautenticacion' | 'invalida' | 'inexistente' | 'estado';
  generacion: number | null;
}

@Injectable()
export class AvisosPlataformaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(hashSesion: string, origen: OrigenAvisos): Promise<FilaAviso[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaAviso[]>`
        SELECT "id", "tipo", "generacion", "estado", "intentos", "fallo",
          "proximo_intento_en" AS "proximoIntentoEn", "resuelto_en" AS "resueltoEn", "reenvios"
        FROM public.avisos_vinculo_operador(${hashSesion}, ${origen.correccionId ?? null}::integer,
          ${origen.reclamoId ?? null}::integer)`;
    });
  }

  async reenviar(
    hashSesion: string,
    id: number,
    generacion: number,
    motivo: string,
  ): Promise<ReenvioRegistrado | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<ReenvioRegistrado[]>`
        SELECT "resultado", "generacion"
        FROM public.reenviar_aviso_operador(${hashSesion}, ${id}::integer, ${generacion}::integer,
          ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }
}
