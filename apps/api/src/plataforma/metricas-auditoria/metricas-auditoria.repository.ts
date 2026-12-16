import { Injectable } from '@nestjs/common';
import type { EventoAuditoriaSoporte } from '@almacenity/tipos';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';

@Injectable()
export class MetricasAuditoriaRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  consultar(hashSesion: string, dias: number): Promise<EventoAuditoriaSoporte[]> {
    return this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw<EventoAuditoriaSoporte[]>`
        SELECT "dia", "accion", "resultado", "codigo", "tope", "total"
        FROM public.metricas_auditoria_soporte(${hashSesion}, ${dias}::integer)`;
    });
  }
}
