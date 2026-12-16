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
    const hash = hashDeIdentificadorSesion(sesion.identificador);
    const [eventos, detecciones] = await disponible(function () {
      return Promise.all([repositorio.consultar(hash, dias), repositorio.detecciones(hash, dias)]);
    });
    return { dias, eventos, detecciones };
  }
}
