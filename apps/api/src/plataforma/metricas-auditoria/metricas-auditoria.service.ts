import { Injectable } from '@nestjs/common';
import type { MetricasAuditoriaSoporte } from '@almacenity/tipos';
import type { SesionPlataformaActual } from '../autenticacion/solicitud-plataforma';
import { disponible } from '../disponibilidad';
import { hashDeIdentificadorSesion } from '../sesiones/sesiones-plataforma.service';
import { MetricasAuditoriaRepository } from './metricas-auditoria.repository';

@Injectable()
export class MetricasAuditoriaService {
  constructor(private readonly repositorio: MetricasAuditoriaRepository) {}

  async consultar(sesion: SesionPlataformaActual, dias: number): Promise<MetricasAuditoriaSoporte> {
    const repositorio = this.repositorio;
    const eventos = await disponible(function () {
      return repositorio.consultar(hashDeIdentificadorSesion(sesion.identificador), dias);
    });
    return { dias, eventos };
  }
}
