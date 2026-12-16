import { Injectable } from '@nestjs/common';
import { ConexionPlataformaService } from '../conexion/conexion-plataforma.service';
import type { AccionSoporteAvisos, CodigoRechazoAccion } from './reglas-rechazos-soporte';

export interface RechazoRegistrable {
  accion: AccionSoporteAvisos;
  objeto: string;
  codigo: CodigoRechazoAccion;
  repeticionMinutos: number;
  maximoDiario: number;
}

@Injectable()
export class RechazosSoporteRepository {
  constructor(private readonly conexion: ConexionPlataformaService) {}

  async registrar(hashSesion: string, rechazo: RechazoRegistrable): Promise<void> {
    await this.conexion.ejecutar(function (cliente) {
      return cliente.$queryRaw`
        SELECT public.registrar_rechazo_accion_operador(${hashSesion}, ${rechazo.accion}::text,
          ${rechazo.objeto}::text, ${rechazo.codigo}::text, ${rechazo.repeticionMinutos}::integer,
          ${rechazo.maximoDiario}::integer)::text`;
    });
  }
}
