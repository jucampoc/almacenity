import { Injectable } from '@nestjs/common';
import type { ColaCorreo } from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

export interface FilaCola extends Omit<ColaCorreo, 'plazoEn'> {
  plazoEn: Date | null;
}

export interface ReanudacionRegistrada {
  resultado: 'registrada' | 'reautenticacion' | 'invalida' | 'inexistente' | 'plazo' | 'vacia';
  afectados: number | null;
}

@Injectable()
export class ColaCorreoRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  listar(hashSesion: string, ambito: string): Promise<FilaCola[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<FilaCola[]>`
        SELECT "id", "tipo", "actual", "plazo_en" AS "plazoEn", "avisos", "reanudables",
          "ultima_reanudacion" AS "ultimaReanudacion"
        FROM public.colas_correo_operador(${hashSesion}, ${ambito})`;
    });
  }

  async reanudar(
    hashSesion: string,
    id: string,
    motivo: string,
  ): Promise<ReanudacionRegistrada | null> {
    const filas = await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<ReanudacionRegistrada[]>`
        SELECT "resultado", "afectados"
        FROM public.reanudar_cola_correo_operador(${hashSesion}, ${id}::text, ${motivo}::text)`;
    });
    return filas[0] ?? null;
  }
}
